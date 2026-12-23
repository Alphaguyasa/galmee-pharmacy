/**
 * Change at the till. Only an aid for the person at the counter: nothing of it is recorded, the drawer figure comes
 * from the sale. Worked out in santim so 0.1 + 0.2 never shows up in somebody's change.
 */

/** Sums people make up from 10, 50, 100 and 200 birr notes. */
const STEPS = [10, 50, 100, 200, 500, 1000] as const;

const santim = (birr: number) => Math.round(birr * 100);

/** "500", "1,000", "47.5" as typed; null when it is not an amount. */
export function parseGiven(text: string): number | null {
  const s = text.replace(/[,\s]/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

/** What to give back, or how much is missing; null while nothing useful is typed. */
export function changeFor(total: number, given: number | null): { back: number } | { missing: number } | null {
  if (given === null || given === 0 || total <= 0) return null;
  const diff = santim(given) - santim(total);
  return diff >= 0 ? { back: diff / 100 } : { missing: -diff / 100 };
}

/** Amounts a customer is likely to hand over for this total: the next round sums, smallest first. */
export function likelyGiven(total: number, max = 4): number[] {
  if (total <= 0) return [];
  const sums = new Set<number>();
  for (const step of STEPS) {
    if (step === 10 && total >= 100) continue; // nobody counts out tens for a bigger sale
    if (step === 1000 && total <= 500) continue;
    const up = Math.ceil(santim(total) / santim(step)) * step;
    if (santim(up) !== santim(total)) sums.add(up);
  }
  return [...sums].sort((a, b) => a - b).slice(0, max);
}
