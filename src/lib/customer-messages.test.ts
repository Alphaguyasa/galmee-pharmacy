import { describe, expect, it } from "vitest";
import { byAge, owingDays, owingText, refillVisitText, saleText, weekOf, type Owing } from "./customer-messages";

const today = "2026-12-23";
const c = (id: string, balance: number, oldestDebtAt: string | null): Owing => ({ id, name: `Customer ${id}`, phone: "0911000001", balance, oldestDebtAt });

describe("messages to customers who owe", () => {
  it("counts days by the calendar in Addis Ababa", () => {
    expect(owingDays(c("a", 1, "2026-12-22T21:30:00Z"), today)).toBe(0);
    expect(owingDays(c("a", 1, "2026-12-22T20:30:00Z"), today)).toBe(1);
    expect(owingDays(c("a", 1, null), today)).toBe(0);
  });
  it("puts a month and longer first, the oldest first, and leaves out who owes nothing", () => {
    const all = [c("new", 50, "2026-12-20T08:00:00Z"), c("old", 10, "2026-10-01T08:00:00Z"), c("month", 90, "2026-11-23T08:00:00Z"), c("none", 0, null), c("day29", 5, "2026-11-24T08:00:00Z")];
    const g = byAge(all, today);
    expect(g.late.map((x) => x.id)).toEqual(["old", "month"]);
    expect(g.recent.map((x) => x.id)).toEqual(["day29", "new"]);
  });
  it("a new week is a new reminder", () => {
    expect([weekOf("2026-12-21"), weekOf("2026-12-23"), weekOf("2026-12-27"), weekOf("2026-12-28")]).toEqual(["2026-12-21", "2026-12-21", "2026-12-21", "2026-12-28"]);
  });
  it("says who asks, how much and since when, in three languages", () => {
    const who = { ...c("a", 1250.5, "2026-12-13T08:00:00Z"), name: "Almaz" };
    for (const lang of ["am", "om", "en"] as const) {
      const text = owingText(lang, "Selam Pharmacy", who);
      expect(text).toMatch(/^Selam Pharmacy/);
      expect(text).toContain("Almaz");
      expect(text).toContain("1,250.50");
      expect(text).toContain("2019");
    }
    expect(owingText("en", "Selam", { ...who, oldestDebtAt: null })).not.toContain("since");
  });
  it("keeps long names short", () => expect(owingText("en", "S".repeat(200), { ...c("a", 1, null), name: "N".repeat(200) }).length).toBeLessThan(260));
});

describe("a sale and a visit as text", () => {
  it("adds up what was paid and what is on credit", () => {
    expect(saleText("en", { shop: "Selam", receiptNo: "12", at: "2026-12-23T08:00:00Z", total: 300, paid: 100.1, balance: 1450 }).split("\n")).toEqual([
      "Selam", expect.stringContaining("Receipt 12, "), "Total: 300.00 birr", "Paid: 100.10 birr", "On credit: 199.90 birr", "You owe us in all: 1,450.00 birr", "Thank you.",
    ]);
  });
  it("a paid sale says only the total", () => expect(saleText("om", { shop: "Selam", receiptNo: null, at: "2026-12-23T08:00:00Z", total: 300, paid: 300, balance: 0 }).split("\n")).toHaveLength(4));
  it("a refill message names no medicine", () => expect(refillVisitText("en", "Selam", "Almaz")).toBe("Selam: Hello Almaz, it is about time for your next visit to us. We are expecting you. To stop these messages, tell us at the pharmacy."));
});
