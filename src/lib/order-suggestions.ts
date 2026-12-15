/**
 * Turns the weekly buy list into the first draft of a supplier order. Quantities are only
 * a starting point the owner edits before placing the order:
 *  - a walk-out: what customers asked for this week (at least one per ask);
 *  - a fast mover: enough for two weeks of this week's sales, or the reorder level if that
 *    is higher, minus what is on the shelf.
 * Expiring stock is never suggested: the buy list prints it so the owner buys less of it.
 * Walk-outs typed as free text (not on the medicine list) cannot be ordered and are counted.
 */

import type { BuyList } from "./buy-list";

export type OrderSuggestion = { itemId: string; qty: number; reason: "walkout" | "fastMover" };

export function suggestedQty(soldWeek: number, reorderLevel: number, qtyOnHand: number): number {
  const target = Math.max(soldWeek * 2, reorderLevel);
  return Math.max(1, Math.ceil(target - Math.max(0, qtyOnHand)));
}

/** A walk-out: what customers asked for this week, at least one per ask. */
export function walkoutQty(w: { qtyAsked: number; asks: number }): number {
  return Math.max(1, Math.ceil(Math.max(w.qtyAsked, w.asks)));
}

export function suggestOrderLines(list: Pick<BuyList, "walkouts" | "fastMovers">): {
  lines: OrderSuggestion[];
  notOnList: number;
} {
  const lines: OrderSuggestion[] = [];
  const seen = new Set<string>();
  let notOnList = 0;

  for (const w of list.walkouts) {
    if (!w.itemId) {
      notOnList += 1;
      continue;
    }
    if (seen.has(w.itemId)) continue;
    seen.add(w.itemId);
    lines.push({ itemId: w.itemId, qty: walkoutQty(w), reason: "walkout" });
  }
  for (const f of list.fastMovers) {
    if (seen.has(f.itemId)) continue;
    seen.add(f.itemId);
    lines.push({ itemId: f.itemId, qty: suggestedQty(f.soldWeek, f.reorderLevel, f.qtyOnHand), reason: "fastMover" });
  }
  return { lines, notOnList };
}
