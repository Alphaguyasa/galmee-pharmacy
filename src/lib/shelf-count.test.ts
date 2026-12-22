import { describe, expect, it } from "vitest";
import { decodeDraft, encodeDraft, isCounted, summarizeCount, type CountItem, type Draft } from "./shelf-count";

const batch = (id: string, qty: number, cost: number) => ({ id, batchNo: id, qty, cost, expiryDate: null });
const item = (id: string, ...batches: CountItem["batches"]): CountItem => ({ id, names: { en: id, am: null, om: null }, sku: null, unit: "strip", batches });
const items = [item("A", batch("a1", 10, 5), batch("a2", 4, 6)), item("B", batch("b1", 20, 2.5)), item("C", batch("c1", 7, 1))];
const c = (itemId: string, book: number, found: number) => ({ itemId, book, found });

describe("summarizeCount", () => {
  it("lists only real differences, the most money first, short and over apart", () => {
    const s = summarizeCount(items, { a1: c("A", 10, 8), a2: c("A", 4, 4), b1: c("B", 20, 30.5) });
    expect(s.countedItems).toBe(2);
    expect(s.differences.map((d) => [d.batch.id, d.diff, d.value])).toEqual([["b1", 10.5, 26.25], ["a1", -2, -10]]);
    expect(s).toMatchObject({ shortValue: 10, overValue: 26.25, stale: [] });
  });
  it("a batch sold from after it was counted must be counted again, never saved over the sale", () => {
    const s = summarizeCount(items, { c1: c("C", 9, 9) });
    expect(s.countedItems).toBe(0);
    expect(s.differences).toEqual([]);
    expect(s.stale.map((x) => x.batch.id)).toEqual(["c1"]);
  });
  it("counts of batches that are gone are ignored", () => {
    expect(summarizeCount(items, { zz: c("Z", 1, 0) })).toMatchObject({ countedItems: 0, differences: [], stale: [] });
  });
});

describe("isCounted", () => {
  it("needs every batch", () => {
    expect(isCounted(items[0], { a1: c("A", 10, 10) })).toBe(false);
    expect(isCounted(items[0], { a1: c("A", 10, 10), a2: c("A", 4, 0) })).toBe(true);
  });
});

describe("the draft on the phone", () => {
  const draft: Draft = { a1: c("A", 10, 0) };
  it("comes back as saved, zero counts included", () => {
    expect(decodeDraft(encodeDraft(draft, 1000), 2000)).toEqual(draft);
    expect(encodeDraft({}, 1000)).toBeNull();
  });
  it("is dropped after three days or when unreadable; bad rows are left out", () => {
    expect(decodeDraft(encodeDraft(draft, 0), 4 * 86_400_000)).toEqual({});
    expect(decodeDraft("{oops", 0)).toEqual({});
    expect(decodeDraft(JSON.stringify({ at: 0, draft: { x: { itemId: "A", book: 1, found: -1 }, y: null } }), 1)).toEqual({});
  });
});
