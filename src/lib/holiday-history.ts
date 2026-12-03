/**
 * Pharmacy adapter for the holiday checklist: turns last year's sale lines in the window around a feast
 * into one row per medicine (total quantity sold), named in the owner's language.
 */
import type { HolidayHistoryRow } from "@/lib/galmee/holiday-checklist";

export type HolidaySoldLine = {
  itemId: string;
  qty: number;
  names: { en: string; am: string | null; om: string | null };
  unit: string | null;
};

export function holidayHistoryRows(lines: readonly HolidaySoldLine[], lang: "en" | "am" | "om"): HolidayHistoryRow[] {
  const byItem = new Map<string, HolidayHistoryRow>();
  for (const l of lines) {
    const qty = Number(l.qty);
    if (!l.itemId || !Number.isFinite(qty) || qty <= 0) continue;
    const prev = byItem.get(l.itemId);
    if (prev) {
      prev.qty += qty;
      continue;
    }
    const name = (lang === "en" ? l.names.en : l.names[lang]?.trim() || l.names.en).trim();
    if (!name) continue;
    byItem.set(l.itemId, { name, qty, ...(l.unit?.trim() ? { unit: l.unit.trim() } : {}) });
  }
  return [...byItem.values()];
}
