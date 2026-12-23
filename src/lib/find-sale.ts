/** Finding an old sale: by the number on the receipt, or by what was bought or who bought it. */

/** How far back a search by name looks; the number on a receipt finds any sale ever made. */
export const FIND_DAYS = 90;
export const FIND_LIMIT = 50;

export type SaleQuery = { kind: "number"; receiptNo: string } | { kind: "words"; words: string };

/**
 * "PS-000123", "ps 123", "000123" and "123" all mean receipt 123. Anything with letters is a name.
 * Characters the database would read as part of the search are dropped.
 */
export function readSaleQuery(typed: unknown): SaleQuery | null {
  if (typeof typed !== "string") return null;
  const q = typed.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 60);
  const number = /^(?:ps)?[\s-]*0*(\d{1,9})$/i.exec(q);
  if (number) return Number(number[1]) > 0 ? { kind: "number", receiptNo: `PS-${number[1].padStart(6, "0")}` } : null;
  const words = q.replace(/[%_*\\"]/g, " ").replace(/\s+/g, " ").trim();
  return words.length >= 2 ? { kind: "words", words } : null;
}

/** Newest first, each sale once, cut to the limit. */
export function mergeSales<T extends { id: string; at: string }>(lists: readonly (readonly T[])[], limit = FIND_LIMIT): { sales: T[]; more: boolean } {
  const byId = new Map<string, T>();
  for (const s of lists.flat()) if (!byId.has(s.id)) byId.set(s.id, s);
  const sales = [...byId.values()].sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
  return { sales: sales.slice(0, limit), more: sales.length > limit };
}
