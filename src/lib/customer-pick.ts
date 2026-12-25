import { phoneSearch } from "./phone";

export type Buyer = { id: string; name: string; phone: string | null };

/** Short lists are quicker to scroll than to search. */
export const SEARCH_FROM = 15;
/** How many customers the list on the sale holds at once; typing narrows it down. */
export const PICK_ROWS = 50;

const plain = (text: string) => text.toLocaleLowerCase().replace(/\s+/g, " ").trim();

/** Customers whose name holds every word typed, or whose phone holds the number typed, however it was written. */
export function findBuyers(buyers: readonly Buyer[], typed: string): Buyer[] {
  const words = plain(typed).split(" ").filter(Boolean);
  if (words.length === 0) return [...buyers];
  const phone = phoneSearch(typed);
  return buyers.filter((b) => words.every((w) => plain(b.name).includes(w)) || (phone !== null && b.phone !== null && b.phone.replace(/[\s-]/g, "").includes(phone)));
}

/** What the list shows: the first matches, and always the one already chosen, so typing never empties the choice. */
export function pickBuyers(buyers: readonly Buyer[], typed: string, chosen: string): { shown: Buyer[]; count: number } {
  const found = findBuyers(buyers, typed);
  const shown = found.slice(0, PICK_ROWS);
  const mine = chosen ? buyers.find((b) => b.id === chosen) : undefined;
  return { shown: mine && !shown.includes(mine) ? [mine, ...shown] : shown, count: found.length };
}

/** Names more than one customer has: these are shown with the phone, or the debt lands on the wrong one. */
export function sharedNames(buyers: readonly Buyer[]): Set<string> {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const b of buyers) {
    const name = plain(b.name);
    if (seen.has(name)) twice.add(name);
    seen.add(name);
  }
  return twice;
}

export const buyerLabel = (b: Buyer, shared: ReadonlySet<string>): string => (b.phone && shared.has(plain(b.name)) ? `${b.name} · ${b.phone}` : b.name);
