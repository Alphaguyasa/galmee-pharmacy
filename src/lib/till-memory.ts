/**
 * What is on the till right now, remembered on this phone: the sale being rung up and the sales put aside while a
 * customer fetches money. Without it, a tap on Stock, a phone call that closes the browser or a dead battery emptied
 * the cart, and a sale that got no answer could be rung up a second time under a new number.
 *
 * Kept per login, for half a day. Prices and stock are taken from the fresh list when it is opened again; the database
 * prices and checks the sale anyway.
 */
import type { Course } from "@/lib/course-memory";
import type { SellableItemDTO } from "@/server/dal/sales";

export type TillLine = { item: SellableItemDTO; qty: number };
export type TillSale = {
  lines: TillLine[];
  payment: string;
  customerId: string;
  /** What is typed as paid now on a credit sale, and how it is paid. */
  paidNow?: { text: string; method: string };
  /** Goes with the sale for good: a resend under the same reference is never recorded twice. */
  clientRef: string;
  courses: Record<string, Course>;
  /** Sent, and no answer yet: it must be sent again exactly as it is. */
  unanswered: boolean;
};
export type HeldSale = { sale: TillSale; at: number };
/** `at`: when the sale on the till was last touched. */
export type TillMemory = { current: TillSale | null; held: HeldSale[]; at: number };

type Stored = TillMemory & { v: 1 };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const PREFIX = "galmee.till.";
export const KEEP_MS = 12 * 60 * 60 * 1000;
/** More than this and nobody finds the right one any more. */
export const MAX_HELD = 8;
export const EMPTY: TillMemory = { current: null, held: [], at: 0 };

export const tillKey = (userId: string) => `${PREFIX}${userId}`;

function isLine(l: unknown): l is TillLine {
  const o = l as TillLine | null;
  return (
    !!o && typeof o === "object" && Number.isInteger(o.qty) && o.qty > 0 &&
    !!o.item && typeof o.item.itemId === "string" && typeof o.item.price === "number" && typeof o.item.names?.en === "string"
  );
}

function isSale(s: unknown): s is TillSale {
  const o = s as TillSale | null;
  return (
    !!o && typeof o === "object" && Array.isArray(o.lines) && o.lines.length > 0 && o.lines.every(isLine) &&
    typeof o.payment === "string" && typeof o.customerId === "string" && typeof o.clientRef === "string" && o.clientRef !== "" &&
    (o.paidNow === undefined || (typeof o.paidNow?.text === "string" && typeof o.paidNow.method === "string")) &&
    typeof o.unanswered === "boolean" && !!o.courses && typeof o.courses === "object"
  );
}

export function readTill(store: Store, userId: string, now: number): TillMemory {
  try {
    const s = JSON.parse(store.getItem(tillKey(userId)) ?? "null") as Stored | null;
    if (!s || s.v !== 1 || !Array.isArray(s.held)) return EMPTY;
    const fresh = (at: unknown) => typeof at === "number" && now - at <= KEEP_MS;
    return {
      // An unanswered sale is never dropped for its age: it may be in the books already.
      current: isSale(s.current) && (s.current.unanswered || fresh(s.at)) ? s.current : null,
      held: s.held.filter((h) => fresh(h?.at) && isSale(h?.sale)).slice(0, MAX_HELD),
      at: s.at,
    };
  } catch {
    return EMPTY;
  }
}

export function writeTill(store: Store, userId: string, memory: Omit<TillMemory, "at">, now: number): void {
  try {
    if (!memory.current && memory.held.length === 0) store.removeItem(tillKey(userId));
    else store.setItem(tillKey(userId), JSON.stringify({ v: 1, ...memory, at: now } satisfies Stored));
  } catch {
    // Storage full or switched off: the till works as before, only without memory.
  }
}

/** The lines with today's price and stock. What is gone or cannot be sold any more is left out and named. */
export function freshLines(
  lines: readonly TillLine[],
  items: readonly SellableItemDTO[],
): { lines: TillLine[]; gone: TillLine[]; changed: boolean } {
  const byId = new Map(items.map((i) => [i.itemId, i]));
  const kept: TillLine[] = [];
  const gone: TillLine[] = [];
  let changed = false;
  for (const line of lines) {
    const now = byId.get(line.item.itemId);
    if (!now || now.qtyOnHand <= 0 || now.price <= 0 || (now.daysLeft !== null && now.daysLeft < 0)) {
      gone.push(line);
      continue;
    }
    const qty = Math.min(line.qty, now.qtyOnHand);
    if (qty !== line.qty || now.price !== line.item.price) changed = true;
    kept.push({ item: now, qty });
  }
  return { lines: kept, gone, changed };
}

export function saleTotal(lines: readonly TillLine[]): number {
  return lines.reduce((sum, l) => sum + Math.round(l.item.price * 100) * l.qty, 0) / 100;
}
