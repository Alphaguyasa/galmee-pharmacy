/**
 * Expired and soon-expiring batches: what must leave the shelf, what a supplier may still take back, and the record of
 * what was removed. Money is what the pharmacy paid for the boxes, not what they would have sold for.
 */
import { formatMessageQty, type MessageLang } from "./supplier-order-message";

/** Suppliers usually want a box back some months before its date; the list looks this far ahead. */
export const EXCHANGE_DAYS = 90;

export type Supplier = { id: string; name: string; phone: string | null };
export type DatedBatch = { id: string; qty: number; cost: number; expiryDate: string; supplier: Supplier | null };

const santim = (qty: number, cost: number) => Math.round(qty * cost * 100);

export function valueOf(rows: readonly { qty: number; cost: number }[]): number {
  return rows.reduce((sum, r) => sum + santim(r.qty, r.cost), 0) / 100;
}

/** Past its date from the day after the printed one, the same rule the till and the database use. */
export function splitByDate<T extends DatedBatch>(batches: readonly T[], today: string, until: string): { expired: T[]; soon: T[] } {
  const byDate = [...batches].filter((b) => b.qty > 0).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.id.localeCompare(b.id));
  return {
    expired: byDate.filter((b) => b.expiryDate < today),
    soon: byDate.filter((b) => b.expiryDate >= today && b.expiryDate <= until),
  };
}

/** One group per supplier, the one with the most money in it first; boxes without a known supplier last. */
export function bySupplier<T extends DatedBatch>(batches: readonly T[]): { supplier: Supplier | null; batches: T[]; value: number }[] {
  const groups = new Map<string, { supplier: Supplier | null; batches: T[] }>();
  for (const b of batches) {
    const key = b.supplier?.id ?? "";
    const g = groups.get(key) ?? { supplier: b.supplier, batches: [] };
    g.batches.push(b);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, value: valueOf(g.batches) }))
    .sort((a, b) => Number(a.supplier === null) - Number(b.supplier === null) || b.value - a.value);
}

const TEXT: Record<MessageLang, { ask: string; batch: string; until: string; thanks: string }> = {
  am: { ask: "እነዚህ መድኃኒቶች ጊዜያቸው ሊያልፍ ነው። መቀየር ወይም መመለስ ይቻላል?", batch: "ባች", until: "እስከ", thanks: "እናመሰግናለን።" },
  om: { ask: "Qorichoonni kun yeroon isaanii darbuuf jira. Jijjiiruun ykn deebisuun ni danda'amaa?", batch: "Baachii", until: "Hanga", thanks: "Galatoomaa." },
  en: { ask: "These medicines will expire soon. Can they be exchanged or returned?", batch: "Batch", until: "Expires", thanks: "Thank you." },
};

/** The question to the supplier, ready for the phone's share menu. */
export function exchangeMessage(input: {
  lang: MessageLang;
  pharmacyName: string;
  supplierName: string;
  lines: { name: string; qty: number; unit: string; batchNo: string | null; expiry: string }[];
}): string {
  const s = TEXT[input.lang];
  return [
    input.supplierName.trim(),
    `${s.ask} (${input.pharmacyName.trim()})`,
    "",
    ...input.lines.map(
      (l, i) =>
        `${i + 1}. ${l.name.trim()} — ${formatMessageQty(l.qty)} ${l.unit}${l.batchNo ? `, ${s.batch} ${l.batchNo}` : ""}, ${s.until} ${l.expiry}`,
    ),
    "",
    s.thanks,
  ].join("\n");
}
