import { describe, expect, it } from "vitest";
import { isShort, orderDelivery, summarizeBySupplier, summarizeSupplier, type HistoryOrder } from "./supplier-history";

const totals = (received: number, ordered = received) => ({ orderedValue: ordered, receivedValue: received, outstandingValue: ordered - received });
const order = (over: Partial<HistoryOrder>): HistoryOrder => ({
  id: "o",
  supplierId: "s1",
  status: "received",
  expectedDate: null,
  createdAt: "2026-11-20T07:00:00Z",
  receivedAt: "2026-11-22T07:00:00Z",
  totals: totals(1000),
  ...over,
});
const month = { from: "2026-11-10", to: "2026-12-09" }; // Hidar 2019
const today = "2026-12-07";

describe("orderDelivery", () => {
  it("is on time when it arrived on or before the expected day (Addis date)", () => {
    expect(orderDelivery(order({ expectedDate: "2026-11-22" }), today)).toBe("onTime");
    // 22:30 UTC on the 21st is already the 22nd in Addis
    expect(orderDelivery(order({ expectedDate: "2026-11-21", receivedAt: "2026-11-21T22:30:00Z" }), today)).toBe("late");
  });
  it("without an expected day an arrival is never late", () => {
    expect(orderDelivery(order({ expectedDate: null }), today)).toBe("onTime");
  });
  it("open orders are waiting, or overdue once the expected day has passed", () => {
    expect(orderDelivery(order({ status: "ordered", receivedAt: null, expectedDate: "2026-12-07" }), today)).toBe("waiting");
    expect(orderDelivery(order({ status: "partial", receivedAt: null, expectedDate: "2026-12-06" }), today)).toBe("overdue");
    expect(orderDelivery(order({ status: "cancelled" }), today)).toBe("cancelled");
  });
  it("short means part arrived and the rest is missing", () => {
    expect(isShort({ status: "partial" })).toBe(true);
    expect(isShort({ status: "received" })).toBe(false);
  });
});

describe("summarizeSupplier", () => {
  it("counts orders, open, late, short and money for orders received in full this month", () => {
    const s = summarizeSupplier(
      [
        order({ id: "a", expectedDate: "2026-11-21", receivedAt: "2026-11-23T08:00:00Z", totals: totals(1200.5) }), // late, this month
        order({ id: "b", receivedAt: "2026-11-05T08:00:00Z", createdAt: "2026-11-01T08:00:00Z", totals: totals(800) }), // last month
        order({ id: "c", status: "partial", receivedAt: null, expectedDate: "2026-12-01", totals: totals(300, 900), createdAt: "2026-12-01T06:00:00Z" }), // short + overdue
        order({ id: "d", status: "ordered", receivedAt: null, expectedDate: "2026-12-10", totals: totals(0, 500) }), // waiting
        order({ id: "e", status: "cancelled", receivedAt: null, totals: totals(0, 999), createdAt: "2026-12-05T06:00:00Z" }),
      ],
      today,
      month,
    );
    expect(s).toEqual({ orders: 4, open: 2, late: 2, short: 1, spentThisMonth: 1200.5, lastOrderAt: "2026-12-01T06:00:00Z" });
  });
  it("groups by supplier", () => {
    const m = summarizeBySupplier([order({ supplierId: "x" }), order({ supplierId: "y" }), order({ supplierId: "y" })], today, month);
    expect(m.get("x")?.orders).toBe(1);
    expect(m.get("y")?.orders).toBe(2);
    expect(m.get("z")).toBeUndefined();
  });
});
