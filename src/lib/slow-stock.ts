/** Medicines that sit: stock on the shelf, nothing sold for a while. Days are Addis Ababa days ('YYYY-MM-DD'). */
import { daysBetween } from "@/lib/ethiopian-date";

export const SLOW_DAYS = [60, 90, 180] as const;
export type SlowDays = (typeof SLOW_DAYS)[number];

export type ShelfItem = {
  id: string;
  batches: { qty: number; cost: number; receivedDay: string; expiryDay: string | null }[];
  lastSoldDay: string | null;
};

export type SlowItem<T extends ShelfItem = ShelfItem> = T & {
  qty: number;
  /** Money sitting in it, at cost. */
  value: number;
  /** Days since the last sale, or since the oldest batch arrived when it never sold. */
  idleDays: number;
  nextExpiry: string | null;
};

/**
 * A medicine counts once its oldest batch on the shelf has had `days` to sell and nothing did;
 * something delivered last week is new, not slow. Most money first.
 */
export function slowStock<T extends ShelfItem>(items: readonly T[], days: number, today: string): { rows: SlowItem<T>[]; total: number } {
  const rows: SlowItem<T>[] = [];
  for (const item of items) {
    const held = item.batches.filter((b) => b.qty > 0);
    if (held.length === 0) continue;
    const oldest = held.reduce((min, b) => (b.receivedDay < min ? b.receivedDay : min), held[0].receivedDay);
    const since = item.lastSoldDay && item.lastSoldDay > oldest ? item.lastSoldDay : oldest;
    const idleDays = daysBetween(today, since);
    if (idleDays < days) continue;
    const expiries = held.flatMap((b) => (b.expiryDay ? [b.expiryDay] : [])).sort();
    rows.push({
      ...item,
      qty: Math.round(held.reduce((s, b) => s + b.qty, 0) * 1000) / 1000,
      value: Math.round(held.reduce((s, b) => s + b.qty * b.cost, 0) * 100) / 100,
      idleDays: item.lastSoldDay ? daysBetween(today, item.lastSoldDay) : idleDays,
      nextExpiry: expiries[0] ?? null,
    });
  }
  rows.sort((a, b) => b.value - a.value || b.idleDays - a.idleDays);
  return { rows, total: Math.round(rows.reduce((s, r) => s + r.value, 0) * 100) / 100 };
}
