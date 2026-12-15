import { describe, expect, it } from "vitest";
import { suggestOrderLines, suggestedQty, walkoutQty } from "./order-suggestions";

const names = (en: string) => ({ en, am: null, om: null });

describe("suggestedQty", () => {
  it("covers two weeks of sales or the reorder level, minus the shelf", () => {
    expect(suggestedQty(10, 5, 3)).toBe(17);
    expect(suggestedQty(2, 30, 4)).toBe(26);
    expect(suggestedQty(1.5, 0, 0)).toBe(3);
  });
  it("always suggests at least one, even when the shelf is full or negative", () => {
    expect(suggestedQty(3, 0, 50)).toBe(1);
    expect(suggestedQty(3, 0, -4)).toBe(6);
  });
});

describe("suggestOrderLines", () => {
  it("orders walk-outs first, then fast movers, once each, and counts free-text walk-outs", () => {
    const { lines, notOnList } = suggestOrderLines({
      walkouts: [
        { itemId: "amox", names: names("Amoxicillin"), asks: 4, qtyAsked: 6, qtyOnHand: 0, rank: 1 },
        { itemId: null, names: names("Unknown syrup"), asks: 2, qtyAsked: 0, qtyOnHand: null, rank: 2 },
        { itemId: "ors", names: names("ORS"), asks: 3, qtyAsked: 0, qtyOnHand: 0, rank: 3 },
      ],
      fastMovers: [
        { itemId: "para", names: names("Paracetamol"), qtyOnHand: 5, reorderLevel: 20, soldWeek: 30 },
        { itemId: "amox", names: names("Amoxicillin"), qtyOnHand: 0, reorderLevel: 0, soldWeek: 1 },
      ],
    });
    expect(lines).toEqual([
      { itemId: "amox", qty: 6, reason: "walkout" },
      { itemId: "ors", qty: 3, reason: "walkout" },
      { itemId: "para", qty: 55, reason: "fastMover" },
    ]);
    expect(notOnList).toBe(1);
  });
  it("is empty for an empty buy list", () => {
    expect(suggestOrderLines({ walkouts: [], fastMovers: [] })).toEqual({ lines: [], notOnList: 0 });
  });
});

describe("walkoutQty", () => {
  it("is what was asked for, at least one per ask", () => {
    expect(walkoutQty({ qtyAsked: 5, asks: 3 })).toBe(5);
    expect(walkoutQty({ qtyAsked: 0, asks: 2 })).toBe(2);
    expect(walkoutQty({ qtyAsked: 1.5, asks: 1 })).toBe(2);
    expect(walkoutQty({ qtyAsked: 0, asks: 0 })).toBe(1);
  });
});
