import { describe, expect, it } from "vitest";
import { checkReceiveDrafts, orderTotals, remainingQty, sortOrders, type ReceiveDraft } from "./purchase-orders";

const draft = (over: Partial<ReceiveDraft> = {}): ReceiveDraft => ({
  lineId: "l1",
  remaining: 10,
  tracksExpiry: true,
  qty: "10",
  unitCost: "12.5",
  batchNo: "",
  expiryDate: "2027-06-30",
  ...over,
});

describe("remainingQty", () => {
  it("never goes below zero and avoids float dust", () => {
    expect(remainingQty({ qty: 1.1, receivedQty: 1 })).toBe(0.1);
    expect(remainingQty({ qty: 5, receivedQty: 5 })).toBe(0);
  });
});

describe("orderTotals", () => {
  it("adds ordered, received and outstanding money and counts open lines", () => {
    const totals = orderTotals([
      { qty: 10, receivedQty: 4, unitCost: 12.5 },
      { qty: 3, receivedQty: 3, unitCost: 100 },
    ]);
    expect(totals).toEqual({
      lineCount: 2,
      openLines: 1,
      orderedValue: 425,
      receivedValue: 350,
      outstandingValue: 75,
    });
  });
});

describe("sortOrders", () => {
  it("puts waiting orders first, oldest first, then finished ones newest first", () => {
    const sorted = sortOrders([
      { id: "a", status: "received" as const, createdAt: "2026-11-01" },
      { id: "b", status: "ordered" as const, createdAt: "2026-11-20" },
      { id: "c", status: "partial" as const, createdAt: "2026-11-10" },
      { id: "d", status: "cancelled" as const, createdAt: "2026-11-25" },
    ]);
    expect(sorted.map((o) => o.id)).toEqual(["c", "b", "d", "a"]);
  });
});

describe("checkReceiveDrafts", () => {
  const today = "2026-11-30";

  it("sends only lines with a quantity, with trimmed batch numbers", () => {
    const result = checkReceiveDrafts(
      [draft({ batchNo: " B-77 " }), draft({ lineId: "l2", qty: "" }), draft({ lineId: "l3", qty: "0" })],
      today,
    );
    expect(result).toEqual({
      ok: true,
      lines: [{ lineId: "l1", qty: 10, unitCost: 12.5, batchNo: "B-77", expiryDate: "2027-06-30" }],
    });
  });

  it("accepts a comma as decimal mark", () => {
    const result = checkReceiveDrafts([draft({ qty: "2,5", unitCost: "3,25" })], today);
    expect(result.ok && result.lines[0]).toMatchObject({ qty: 2.5, unitCost: 3.25 });
  });

  it("refuses more than what is still to arrive", () => {
    expect(checkReceiveDrafts([draft({ qty: "11" })], today)).toEqual({
      ok: false,
      error: "overReceipt",
      lineId: "l1",
    });
  });

  it("needs the expiry for drugs that track it, and refuses a passed date", () => {
    expect(checkReceiveDrafts([draft({ expiryDate: "" })], today)).toMatchObject({ error: "expiryRequired" });
    expect(checkReceiveDrafts([draft({ expiryDate: today })], today)).toMatchObject({ error: "expired" });
    expect(checkReceiveDrafts([draft({ expiryDate: "", tracksExpiry: false })], today)).toMatchObject({ ok: true });
  });

  it("refuses bad numbers and an empty receipt", () => {
    expect(checkReceiveDrafts([draft({ qty: "abc" })], today)).toMatchObject({ error: "qty" });
    expect(checkReceiveDrafts([draft({ unitCost: "" })], today)).toMatchObject({ error: "cost" });
    expect(checkReceiveDrafts([draft({ qty: "" })], today)).toEqual({ ok: false, error: "nothing" });
  });

  it("skips lines that are already fully received", () => {
    expect(checkReceiveDrafts([draft({ remaining: 0 })], today)).toEqual({ ok: false, error: "nothing" });
  });
});
