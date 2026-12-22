import { describe, expect, it } from "vitest";
import { computeProfit } from "./profit";

const out = (itemId: string, qty: number, cost: number) => ({ itemId, type: "out", qty, reason: "sale", cost });
const adjust = (qty: number, reason: string, cost = 10) => ({ itemId: "a", type: "adjust", qty, reason, cost });

describe("computeProfit", () => {
  it("uses the cost of the batches that were really sold, also when one sale took two", () => {
    const p = computeProfit([{ itemId: "a", qty: 5, price: 15 }], [out("a", 3, 10), out("a", 2, 12)]);
    expect(p).toMatchObject({ sold: 75, cost: 54, earned: 21, percent: 28, soldUnknownCost: 0 });
  });
  it("keeps sales with no recorded cost apart instead of calling them all profit", () => {
    const p = computeProfit(
      [{ itemId: "a", qty: 1, price: 20 }, { itemId: "b", qty: 1, price: 100 }],
      [out("a", 1, 15), out("b", 1, 0)],
    );
    expect(p).toMatchObject({ sold: 120, soldUnknownCost: 100, earned: 5, percent: 25 });
    expect(p.items.map((i) => i.itemId)).toEqual(["a"]);
  });
  it("sorts medicines by what they earned, losses last", () => {
    const p = computeProfit(
      [{ itemId: "a", qty: 1, price: 9 }, { itemId: "b", qty: 1, price: 30 }],
      [out("a", 1, 10), out("b", 1, 20)],
    );
    expect(p.items.map((i) => [i.itemId, i.earned])).toEqual([["b", 10], ["a", -1]]);
  });
  it("adds up lost stock by reason; a count can give some back; returns are not a loss; deliveries are ignored", () => {
    const p = computeProfit([], [adjust(-3, "expired"), adjust(-1, "damaged"), adjust(-2, "count"), adjust(1, "count"), adjust(-4, "returned"), { itemId: "a", type: "in", qty: 9, reason: null, cost: 10 }]);
    expect(p.losses).toEqual([{ kind: "expired", value: 30 }, { kind: "damaged", value: 10 }, { kind: "count", value: 10 }]);
    expect(p).toMatchObject({ lost: 50, returned: 40, earned: 0, percent: null });
  });
  it("part units do not leave fractions of a cent", () => {
    const p = computeProfit([{ itemId: "a", qty: 0.333, price: 10 }], [out("a", 0.333, 7.77)]);
    expect(p).toMatchObject({ sold: 3.33, cost: 2.59, earned: 0.74 });
  });

  it("takes a return off the sales, and its cost only when the box went back on the shelf", () => {
    const back = (qty: number, cost: number) => ({ itemId: "a", type: "in", qty, reason: "return", cost });
    const line = { itemId: "a", price: 15 };
    expect(computeProfit([{ ...line, qty: 5 }], [out("a", 5, 10), back(2, 10)], [{ ...line, qty: 2 }])).toMatchObject({ sold: 45, cost: 30, earned: 15 });
    expect(computeProfit([{ ...line, qty: 5 }], [out("a", 5, 10)], [{ ...line, qty: 2 }])).toMatchObject({ sold: 45, cost: 50, earned: -5 });
    // Sold last month, brought back spoiled this month: this month carries the loss.
    expect(computeProfit([], [], [{ ...line, qty: 2 }])).toMatchObject({ sold: -30, earned: -30, percent: null });
  });
});
