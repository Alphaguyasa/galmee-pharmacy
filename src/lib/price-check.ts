/**
 * Which selling prices no longer fit what the last delivery cost, and a price that would.
 * Money is compared in cents.
 */
import { margin } from "@/lib/medicine";

export type PricedItem = { id: string; price: number; cost: number };
export type PriceProblem<T extends PricedItem = PricedItem> = T & {
  state: "none" | "loss" | "thin";
  /** What one sale earns at today's price (negative for a loss). */
  earned: number;
  suggested: number | null;
};

/** Fewer priced medicines than this say nothing about how the pharmacy usually prices. */
const MIN_FOR_USUAL = 5;

/** The markup this pharmacy usually takes: the middle one of all prices above cost. 0.25 = 25%. */
export function usualMarkup(items: readonly PricedItem[]): number | null {
  const marks = items
    .filter((i) => i.cost > 0 && i.price > i.cost)
    .map((i) => (i.price - i.cost) / i.cost)
    .sort((a, b) => a - b);
  if (marks.length < MIN_FOR_USUAL) return null;
  const mid = Math.floor(marks.length / 2);
  return marks.length % 2 ? marks[mid] : (marks[mid - 1] + marks[mid]) / 2;
}

/** Cost plus the usual markup, rounded up to a price people can pay: 50 cents under 20 birr, whole birr above. */
export function suggestPrice(cost: number, markup: number | null): number | null {
  if (markup === null || !(cost > 0)) return null;
  const raw = Math.round(cost * (1 + markup) * 100);
  const step = raw < 2000 ? 50 : 100;
  return (Math.ceil(raw / step) * step) / 100;
}

/** Medicines with no price, sold below cost, or with almost nothing left, in that order; the worst share first. */
export function findPriceProblems<T extends PricedItem>(
  items: readonly T[],
  markup: number | null = usualMarkup(items),
): { problems: PriceProblem<T>[]; markup: number | null } {
  const rank = { none: 0, loss: 1, thin: 2 } as const;
  const problems: PriceProblem<T>[] = [];
  for (const i of items) {
    const m = margin(i.price, i.cost);
    const state = !(i.price > 0) ? "none" : m && m.state !== "ok" ? m.state : null;
    if (!state) continue;
    problems.push({ ...i, state, earned: m?.earned ?? 0, suggested: suggestPrice(i.cost, markup) });
  }
  const share = (p: PriceProblem) => (p.cost > 0 ? p.earned / p.cost : 0);
  problems.sort((a, b) => rank[a.state] - rank[b.state] || share(a) - share(b));
  return { problems, markup };
}

/**
 * After a delivery: medicines whose selling price no longer covers what was just paid (or barely does).
 * `markup` is the pharmacy's usual one, worked out over all its medicines, not just this delivery.
 * A medicine on two lines is judged by the dearer one, since that is the one the price must cover.
 */
export function pricesAfterDelivery<T extends PricedItem>(lines: readonly T[], markup: number | null): PriceProblem<T>[] {
  const dearest = new Map<string, T>();
  for (const l of lines) {
    const seen = dearest.get(l.id);
    if (!seen || l.cost > seen.cost) dearest.set(l.id, l);
  }
  return findPriceProblems([...dearest.values()], markup).problems;
}
