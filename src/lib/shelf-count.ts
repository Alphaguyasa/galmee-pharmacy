/**
 * Counting the shelf, medicine by medicine. What was counted stays on this phone until it is saved,
 * so a dead battery or a customer at the counter does not lose the work. Pure rules plus the draft's storage.
 */
export type CountBatch = { id: string; batchNo: string | null; qty: number; cost: number; expiryDate: string | null };
export type CountItem = {
  id: string;
  names: { en: string; am: string | null; om: string | null };
  sku: string | null;
  unit: string;
  batches: CountBatch[];
};
/** One counted batch: what the book said when it was counted, and what was on the shelf. */
export type Counted = { itemId: string; book: number; found: number };
export type Draft = Record<string, Counted>;

export type CountRow = { item: CountItem; batch: CountBatch; found: number; diff: number; value: number };
export type CountSummary = {
  countedItems: number;
  /** Only the batches where shelf and book differ, the largest money first. */
  differences: CountRow[];
  /** Batches whose book number moved after they were counted: they need a new count. */
  stale: { item: CountItem; batch: CountBatch }[];
  shortValue: number;
  overValue: number;
};

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

export function summarizeCount(items: readonly CountItem[], draft: Draft): CountSummary {
  const differences: CountRow[] = [];
  const stale: CountSummary["stale"] = [];
  let countedItems = 0;
  for (const item of items) {
    let counted = false;
    for (const batch of item.batches) {
      const c = draft[batch.id];
      if (!c) continue;
      if (c.book !== batch.qty) {
        stale.push({ item, batch });
        continue;
      }
      counted = true;
      const diff = round(c.found - batch.qty, 3);
      if (diff !== 0) differences.push({ item, batch, found: c.found, diff, value: round(diff * batch.cost, 2) });
    }
    if (counted) countedItems += 1;
  }
  differences.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const sum = (rows: CountRow[]) => round(rows.reduce((s, r) => s + Math.abs(r.value), 0), 2);
  return {
    countedItems,
    differences,
    stale,
    shortValue: sum(differences.filter((d) => d.diff < 0)),
    overValue: sum(differences.filter((d) => d.diff > 0)),
  };
}

/** A medicine is done when every batch of it has a count that still fits the book. */
export function isCounted(item: CountItem, draft: Draft): boolean {
  return item.batches.every((b) => draft[b.id]?.book === b.qty);
}

/** A count older than this describes a shelf that no longer exists. */
const KEEP_MS = 3 * 24 * 60 * 60 * 1000;
export const countKey = (tenantId: string) => `galmee.count.${tenantId}`;

export function encodeDraft(draft: Draft, now: number): string | null {
  return Object.keys(draft).length === 0 ? null : JSON.stringify({ at: now, draft });
}

const isQty = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

export function decodeDraft(raw: string | null, now: number): Draft {
  if (!raw) return {};
  try {
    const s = JSON.parse(raw) as { at?: unknown; draft?: unknown };
    if (typeof s.at !== "number" || now - s.at > KEEP_MS || !s.draft || typeof s.draft !== "object") return {};
    const out: Draft = {};
    for (const [id, c] of Object.entries(s.draft as Record<string, Partial<Counted> | null>)) {
      if (c && typeof c.itemId === "string" && isQty(c.book) && isQty(c.found)) out[id] = { itemId: c.itemId, book: c.book, found: c.found };
    }
    return out;
  } catch {
    return {};
  }
}

export function loadDraft(tenantId: string): Draft {
  try {
    return decodeDraft(localStorage.getItem(countKey(tenantId)), Date.now());
  } catch {
    return {};
  }
}

export function storeDraft(tenantId: string, draft: Draft): void {
  try {
    const value = encodeDraft(draft, Date.now());
    if (value) localStorage.setItem(countKey(tenantId), value);
    else localStorage.removeItem(countKey(tenantId));
  } catch {
    // Storage switched off: the count still works, it just does not survive closing the page.
  }
}
