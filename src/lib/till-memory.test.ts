import { describe, expect, it } from "vitest";
import type { SellableItemDTO } from "@/server/dal/sales";
import { EMPTY, freshLines, KEEP_MS, MAX_HELD, readTill, saleTotal, tillKey, writeTill, type TillSale } from "./till-memory";

const item = (id: string, over: Partial<SellableItemDTO> = {}) =>
  ({ itemId: id, names: { en: id, am: null, om: null }, sku: null, unit: "tablet", price: 2.5, qtyOnHand: 100, daysLeft: 200, ...over }) as SellableItemDTO;
const sale = (over: Partial<TillSale> = {}): TillSale => ({
  lines: [{ item: item("a"), qty: 3 }], payment: "cash", customerId: "", clientRef: "ref-1", courses: {}, unanswered: false, ...over,
});
function memory() {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe("what the till remembers", () => {
  it("brings the sale and the ones put aside back, for the same login only", () => {
    const s = memory();
    writeTill(s, "me", { current: sale(), held: [{ sale: sale({ clientRef: "ref-2" }), at: 5 }] }, 10);
    expect(readTill(s, "me", 20)).toEqual({ current: sale(), held: [{ sale: sale({ clientRef: "ref-2" }), at: 5 }], at: 10 });
    expect(readTill(s, "other", 20)).toEqual(EMPTY);
  });

  it("keeps what was typed as paid now", () => {
    const s = memory();
    writeTill(s, "me", { current: sale({ payment: "credit", paidNow: { text: "60", method: "cash" } }), held: [] }, 0);
    expect(readTill(s, "me", 1).current?.paidNow).toEqual({ text: "60", method: "cash" });
  });

  it("forgets after half a day, except a sale that may already be recorded", () => {
    const s = memory();
    writeTill(s, "me", { current: sale(), held: [{ sale: sale(), at: 0 }] }, 0);
    expect(readTill(s, "me", KEEP_MS + 1)).toMatchObject({ current: null, held: [] });
    writeTill(s, "me", { current: sale({ unanswered: true }), held: [] }, 0);
    expect(readTill(s, "me", KEEP_MS * 9).current?.clientRef).toBe("ref-1");
  });

  it("leaves nothing behind when the till is empty", () => {
    const s = memory();
    writeTill(s, "me", { current: sale(), held: [] }, 0);
    writeTill(s, "me", { current: null, held: [] }, 1);
    expect(s.m.size).toBe(0);
  });

  it("ignores what it cannot read", () => {
    const s = memory();
    for (const bad of ["", "{", "[]", '{"v":2}', '{"v":1,"at":0,"current":{"lines":[]},"held":[{}]}']) {
      s.m.set(tillKey("me"), bad);
      expect(readTill(s, "me", 1), bad).toMatchObject({ current: null, held: [] });
    }
    const held = Array.from({ length: 12 }, () => ({ sale: sale(), at: 0 }));
    s.m.set(tillKey("me"), JSON.stringify({ v: 1, at: 0, current: null, held }));
    expect(readTill(s, "me", 1).held).toHaveLength(MAX_HELD);
  });

  it("works without storage", () => {
    const no = () => {
      throw new Error("denied");
    };
    const s = { getItem: no, setItem: no, removeItem: no };
    expect(() => writeTill(s, "me", { current: sale(), held: [] }, 0)).not.toThrow();
    expect(readTill(s, "me", 0)).toMatchObject({ current: null, held: [] });
  });
});

describe("opening it again", () => {
  it("takes the price and stock of now and names what cannot be sold any more", () => {
    const lines = ["a", "b", "c", "d"].map((id) => ({ item: item(id), qty: 10 }));
    const now = [item("a"), item("b", { price: 3, qtyOnHand: 4 }), item("c", { qtyOnHand: 0 })];
    const r = freshLines(lines, now);
    expect(r.lines.map((l) => [l.item.itemId, l.qty, l.item.price])).toEqual([["a", 10, 2.5], ["b", 4, 3]]);
    expect(r.gone.map((l) => l.item.itemId)).toEqual(["c", "d"]);
    expect(r.changed).toBe(true);
    expect(freshLines(lines.slice(0, 1), now)).toMatchObject({ gone: [], changed: false });
  });

  it("adds up in santim", () => {
    expect(saleTotal([{ item: item("a", { price: 0.1 }), qty: 3 }, { item: item("b", { price: 0.2 }), qty: 1 }])).toBe(0.5);
  });
});
