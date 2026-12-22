import { describe, expect, it } from "vitest";
import { slowStock } from "./slow-stock";

const today = "2026-12-22";
const batch = (qty: number, cost: number, receivedDay: string, expiryDay: string | null = null) => ({ qty, cost, receivedDay, expiryDay });
const ids = (r: { rows: { id: string }[] }) => r.rows.map((x) => x.id);

describe("slowStock", () => {
  it("lists what has not sold for the period, most money first, with the total", () => {
    const r = slowStock(
      [
        { id: "small", batches: [batch(2, 10, "2026-06-01")], lastSoldDay: "2026-09-01" },
        { id: "big", batches: [batch(10, 50.05, "2026-06-01", "2027-05-01"), batch(1, 1, "2026-07-01", "2027-02-01")], lastSoldDay: null },
        { id: "sells", batches: [batch(10, 50, "2026-06-01")], lastSoldDay: "2026-12-20" },
      ],
      60,
      today,
    );
    expect(ids(r)).toEqual(["big", "small"]);
    expect(r.total).toBe(521.5);
    expect(r.rows[0]).toMatchObject({ qty: 11, value: 501.5, nextExpiry: "2027-02-01" });
    expect(r.rows[1].idleDays).toBe(112);
  });
  it("a new delivery is not slow, even when the medicine sold long ago", () => {
    expect(ids(slowStock([{ id: "new", batches: [batch(5, 5, "2026-12-10")], lastSoldDay: "2026-03-01" }], 60, today))).toEqual([]);
  });
  it("an empty shelf is not slow stock", () => {
    expect(ids(slowStock([{ id: "gone", batches: [batch(0, 5, "2026-01-10")], lastSoldDay: null }], 60, today))).toEqual([]);
  });
  it("the longer period is stricter, and the exact day counts", () => {
    const item = { id: "x", batches: [batch(1, 1, "2026-01-01")], lastSoldDay: "2026-10-23" };
    expect(ids(slowStock([item], 60, today))).toEqual(["x"]);
    expect(ids(slowStock([item], 61, today))).toEqual([]);
  });
});
