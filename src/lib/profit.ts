/**
 * What the pharmacy earned on its sales: the money sold for minus what those exact boxes cost
 * (each sale remembers the batches it came from), and what stock was lost. All sums in cents.
 */
import { describeMovement, type MovementKind } from "@/lib/medicine";

export type ProfitMovement = { itemId: string; type: string; qty: number; reason: string | null; cost: number };
export type ProfitSaleLine = { itemId: string; qty: number; price: number };

export type ItemProfit = { itemId: string; sold: number; cost: number; earned: number };
export type LossKind = "expired" | "damaged" | "lost" | "count" | "other";
export type Profit = {
  sold: number;
  /** Sales of medicines whose cost is not recorded: left out of `cost` and `earned`. */
  soldUnknownCost: number;
  cost: number;
  earned: number;
  /** Earned as a share of the sales it came from, whole percent. */
  percent: number | null;
  items: ItemProfit[];
  /** Stock that left without being sold, at cost. A count that found more than the book lowers "count". */
  losses: { kind: LossKind; value: number }[];
  lost: number;
  returned: number;
};

const LOSS_ORDER: LossKind[] = ["expired", "damaged", "lost", "count", "other"];
const isLoss = (k: MovementKind): k is LossKind => (LOSS_ORDER as string[]).includes(k);

/**
 * `takenBack` are the lines customers brought back in the period: their price comes off what was sold. Their cost comes
 * off only when the box went back on the shelf (the movement says so); a box that could not be sold again stays a cost.
 */
export function computeProfit(lines: readonly ProfitSaleLine[], movements: readonly ProfitMovement[], takenBack: readonly ProfitSaleLine[] = []): Profit {
  const sold = new Map<string, number>();
  const cost = new Map<string, number>();
  const unknown = new Set<string>();
  const losses = new Map<LossKind, number>();
  let returned = 0;

  // Fractions of a cent are kept while adding and rounded once per medicine, like the sale totals are.
  const add = <K,>(m: Map<K, number>, k: K, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const l of lines) add(sold, l.itemId, l.qty * l.price * 100);
  for (const l of takenBack) add(sold, l.itemId, -l.qty * l.price * 100);
  for (const m of movements) {
    const { kind, change } = describeMovement(m);
    if (kind === "sold" || kind === "broughtBack") {
      if (m.cost > 0) add(cost, m.itemId, -change * m.cost * 100);
      else unknown.add(m.itemId);
    } else if (kind === "returned") returned += -change * m.cost * 100;
    else if (isLoss(kind)) add(losses, kind, -change * m.cost * 100);
  }

  let total = 0;
  let totalUnknown = 0;
  let totalCost = 0;
  const items: ItemProfit[] = [];
  for (const [itemId, raw] of sold) {
    const s = Math.round(raw);
    total += s;
    if (unknown.has(itemId) || (!cost.has(itemId) && s > 0)) {
      totalUnknown += s;
      continue;
    }
    const c = Math.round(cost.get(itemId) ?? 0);
    totalCost += c;
    items.push({ itemId, sold: s / 100, cost: c / 100, earned: (s - c) / 100 });
  }
  items.sort((a, b) => b.earned - a.earned);
  const known = total - totalUnknown;
  const lossRows = LOSS_ORDER.flatMap((kind) => {
    const v = Math.round(losses.get(kind) ?? 0);
    return v === 0 ? [] : [{ kind, value: v / 100 }];
  });
  return {
    sold: total / 100,
    soldUnknownCost: totalUnknown / 100,
    cost: totalCost / 100,
    earned: (known - totalCost) / 100,
    percent: known > 0 ? Math.round(((known - totalCost) / known) * 100) : null,
    items,
    losses: lossRows,
    lost: Math.round(lossRows.reduce((s, l) => s + l.value * 100, 0)) / 100,
    returned: Math.round(returned) / 100,
  };
}
