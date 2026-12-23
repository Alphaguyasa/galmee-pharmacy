import { describe, expect, it } from "vitest";
import { dueCounts, dueState, sortSuppliers, supplierBook, supplierError, supplierTotals, type SupplierEntry } from "./supplier-book";

const entry = (id: string, kind: "bill" | "payment", amount: number, day: string, more: Partial<SupplierEntry> = {}): SupplierEntry => ({
  id, kind, amount, day, createdAt: `${day}T08:00:00Z`, dueDay: null, method: kind === "payment" ? "cash" : null, note: null, voidReason: null, ...more,
});

describe("the supplier book", () => {
  it("shows the newest first, each with what was owed after it", () => {
    const rows = supplierBook([entry("c", "payment", 300.1, "2026-12-20"), entry("a", "bill", 1000.2, "2026-12-01"), entry("b", "bill", 500, "2026-12-10")]);
    expect(rows.map((r) => [r.id, r.after])).toEqual([["c", 1200.1], ["b", 1500.2], ["a", 1000.2]]);
  });
  it("a struck out row stays readable and changes nothing", () => {
    const rows = supplierBook([entry("a", "bill", 1000, "2026-12-01"), entry("b", "payment", 1000, "2026-12-02", { voidReason: "wrong one" }), entry("c", "bill", 1, "2026-12-03")]);
    expect(rows.map((r) => r.after)).toEqual([1001, null, 1000]);
  });
  it("a payment written down later for an earlier day takes its place by day", () => {
    const rows = supplierBook([entry("a", "bill", 10, "2026-12-01"), entry("b", "bill", 10, "2026-12-05"), entry("c", "payment", 10, "2026-12-03", { createdAt: "2026-12-09T08:00:00Z" })]);
    expect(rows.map((r) => [r.id, r.after])).toEqual([["b", 10], ["c", 0], ["a", 10]]);
  });
});

describe("who to pay first", () => {
  const s = (name: string, balance: number, nextDue: string | null) => ({ id: name, name, phone: null, active: true, balance, nextDue, openSince: null });
  it("late, soon, later, or no day agreed", () => {
    const at = (b: number, d: string | null) => dueState(b, d, "2026-12-23", "2026-12-30");
    expect([at(5, "2026-12-22"), at(5, "2026-12-23"), at(5, "2026-12-30"), at(5, "2026-12-31"), at(5, null), at(0, "2026-01-01"), at(-5, "2026-01-01")]).toEqual(["late", "soon", "soon", "later", null, null, null]);
  });
  it("the first day to pay comes first, the paid ones last", () => {
    const list = [s("Zero", 0, null), s("No day", 900, null), s("Later", 10, "2027-01-05"), s("Ahead", -50, null), s("Late", 5, "2026-12-01")];
    expect(sortSuppliers(list).map((x) => x.name)).toEqual(["Late", "Later", "No day", "Ahead", "Zero"]);
  });
  it("counts who is late and who comes due this week", () => {
    expect(dueCounts([s("a", 5, "2026-12-01"), s("b", 5, "2026-12-24"), s("c", 5, "2026-12-30"), s("d", 0, "2026-12-01"), s("e", 5, null)], "2026-12-23", "2026-12-30")).toEqual({ late: 1, soon: 2 });
  });
  it("money paid ahead to one does not hide what is owed to another", () => {
    expect(supplierTotals([{ balance: 100.1 }, { balance: 200.2 }, { balance: -300 }, { balance: 0 }])).toEqual({ owed: 300.3, owedTo: 2, ahead: 300 });
  });
});

it("names the database's refusals", () => {
  expect(["bad_amount", "bad_due", "client_ref_reused", "locked", "something else"].map(supplierError)).toEqual([
    "errorAmount", "errorDue", "errorReused", "errorLocked", "errorSave",
  ]);
});
