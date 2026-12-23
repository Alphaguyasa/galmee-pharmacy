/**
 * The level at which a medicine counts as low. Most lists are imported without one, and then the low-stock figure, the
 * owner's evening message and the buy list stay silent until the shelf is empty. This works a level out from what is
 * really sold, for as many days as the pharmacy needs between two deliveries; a person decides before it is saved.
 */
export const LEVEL_DAYS = [7, 14, 30] as const;
export type LevelDays = (typeof LEVEL_DAYS)[number];
/** How far back sales are read. */
export const SALES_DAYS = 56;
/** Fewer days with a sale than this say nothing about the pace. */
const MIN_SALE_DAYS = 3;
/** A medicine new on the list is judged over the time it was sold, but never over less than two weeks. */
const MIN_DAYS = 14;

export type LevelInput = {
  level: number;
  /** Day the medicine came on the list, "YYYY-MM-DD". */
  sinceDay: string;
  /** What was sold per day (returns already off), day → quantity. */
  sold: ReadonlyMap<string, number>;
};
export type LevelAdvice = { kind: "none" | "low" | "high"; suggested: number; perWeek: number };

const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** 7 stays 7, 23 becomes 25, 143 becomes 150: a level is a rule of thumb, not a measurement. */
export function roundLevel(n: number): number {
  if (n <= 0) return 0;
  const step = n >= 100 ? 10 : n >= 20 ? 5 : 1;
  return Math.ceil(n / step) * step;
}

/** What to say about one medicine's level, or null when it fits or too little was sold to tell. */
export function levelAdvice(input: LevelInput, days: LevelDays, today: string): LevelAdvice | null {
  const quantities = [...input.sold.values()].filter((q) => q > 0);
  if (quantities.length < MIN_SALE_DAYS) return null;
  const listed = dayNumber(today) - dayNumber(input.sinceDay) + 1;
  const observed = Math.min(SALES_DAYS, Math.max(MIN_DAYS, Number.isFinite(listed) ? listed : SALES_DAYS));
  const perDay = quantities.reduce((s, q) => s + q, 0) / observed;
  const suggested = roundLevel(perDay * days);
  const perWeek = Math.round(perDay * 7 * 10) / 10;
  if (input.level <= 0) return { kind: "none", suggested, perWeek };
  if (input.level * 2 < suggested) return { kind: "low", suggested, perWeek };
  if (input.level > suggested * 3 && input.level - suggested >= 5) return { kind: "high", suggested, perWeek };
  return null;
}

const ORDER = { none: 0, low: 1, high: 2 } as const;

/** Those without a level first, and within each group what brings in the most money first. */
export function sortAdvice<T extends { advice: LevelAdvice; price: number; id: string }>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) => ORDER[a.advice.kind] - ORDER[b.advice.kind] || b.advice.perWeek * b.price - a.advice.perWeek * a.price || a.id.localeCompare(b.id),
  );
}
