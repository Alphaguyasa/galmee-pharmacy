/**
 * "Refills due": customers who buy the same medicine again and again at a steady pace (a monthly blood-pressure or
 * diabetes medicine), whose next purchase is due about now. Worked out only from this business's own sales to named
 * customers; nothing is sent to anyone, the owner decides whether to phone.
 */
export type Purchase = { customerId: string; itemId: string; day: string /* YYYY-MM-DD, Addis Ababa */ };
export type RefillDue = {
  customerId: string;
  itemId: string;
  times: number;
  /** Typical days between purchases (median). */
  everyDays: number;
  lastDay: string;
  dueDay: string;
  /** Negative = overdue by that many days. */
  inDays: number;
};

export const REFILL_RULES = {
  minTimes: 3, // two gaps at least, so one repeat is not a pattern
  minEvery: 14,
  maxEvery: 100,
  /** Gaps may differ from the typical one by this share and still count as steady. */
  steady: 0.35,
  windowBefore: 7, // shown from a week before the due day
  windowAfter: 14, // and until two weeks late (later than that, they probably buy elsewhere)
  limit: 50,
} as const;

const DAY = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T00:00:00Z`);
const addDays = (d: string, n: number) => new Date(toTime(d) + n * DAY).toISOString().slice(0, 10);

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Every steady repeat pattern (customer × medicine) as of today, due or not. */
export function steadyRepeats(purchases: Purchase[], today: string): RefillDue[] {
  const byPair = new Map<string, Set<string>>();
  for (const p of purchases) {
    if (!p.customerId || !p.itemId || !/^\d{4}-\d{2}-\d{2}$/.test(p.day)) continue;
    const k = `${p.customerId}|${p.itemId}`;
    const days = byPair.get(k) ?? new Set<string>();
    days.add(p.day); // two sales on one day are one purchase
    byPair.set(k, days);
  }
  const out: RefillDue[] = [];
  for (const [k, set] of byPair) {
    const days = [...set].sort();
    if (days.length < REFILL_RULES.minTimes) continue;
    const gaps = days.slice(1).map((d, i) => Math.round((toTime(d) - toTime(days[i])) / DAY));
    // Today's habit: the typical of the last three gaps, and the last two must both be close to it.
    const every = Math.round(median(gaps.slice(-3)));
    if (every < REFILL_RULES.minEvery || every > REFILL_RULES.maxEvery) continue;
    if (gaps.slice(-2).some((g) => Math.abs(g - every) > every * REFILL_RULES.steady)) continue;
    const lastDay = days[days.length - 1];
    const dueDay = addDays(lastDay, every);
    const [customerId, itemId] = k.split("|");
    out.push({ customerId, itemId, times: days.length, everyDays: every, lastDay, dueDay, inDays: Math.round((toTime(dueDay) - toTime(today)) / DAY) });
  }
  return out.sort((a, b) => a.inDays - b.inDays || b.times - a.times);
}

/** The ones due from a week before to two weeks after today, overdue first. */
export function refillsDue(purchases: Purchase[], today: string): RefillDue[] {
  return steadyRepeats(purchases, today)
    .filter((r) => r.inDays <= REFILL_RULES.windowBefore && r.inDays >= -REFILL_RULES.windowAfter)
    .slice(0, REFILL_RULES.limit);
}
