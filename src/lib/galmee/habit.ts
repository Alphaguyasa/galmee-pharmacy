/**
 * Galmee kit: usage signals the ledger cannot see (first app open of the day, a tap on a link from a Telegram
 * summary, an action done after arriving from such a link). They feed the per-business "days active" numbers;
 * there is no per-person screen anywhere. Sent through the `habit_mark` RPC; while the database does not have it
 * yet, nothing is shown and nothing is retried more than once a day.
 */

export const HABIT_KINDS = ["app_open", "summary_read", "action_from_summary"] as const;
export type HabitKind = (typeof HABIT_KINDS)[number];

/** Query parameter that links from a Telegram summary carry (`?src=summary`). */
export const SUMMARY_PARAM = "src";
export const SUMMARY_VALUE = "summary";

const OPEN_KEY = "galmee.habit.open";
const FROM_SUMMARY_KEY = "galmee.habit.fromSummary";

/** Minimal storage shape (localStorage / sessionStorage, or a Map-backed fake in tests). */
export type KeyValueStore = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };

export function isHabitKind(value: unknown): value is HabitKind {
  return typeof value === "string" && (HABIT_KINDS as readonly string[]).includes(value);
}

/** Storage key for "this person already sent today's app_open on this device". */
export function openKey(userId: string): string {
  return `${OPEN_KEY}.${userId}`;
}

/** True when today's app_open has not been sent yet for this person on this device. */
export function needsAppOpen(store: KeyValueStore | null, userId: string, day: string): boolean {
  if (!store) return true;
  try {
    return store.getItem(openKey(userId)) !== day;
  } catch {
    return true;
  }
}

/** Remember that today's app_open was sent (or that the database cannot take it today). */
export function rememberAppOpen(store: KeyValueStore | null, userId: string, day: string): void {
  try {
    store?.setItem(openKey(userId), day);
  } catch {
    // Private mode or storage full: at worst one more call tomorrow-style; nothing to show.
  }
}

/** True when the current address came from a Telegram summary link. */
export function cameFromSummary(search: string | URLSearchParams): boolean {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  return params.get(SUMMARY_PARAM) === SUMMARY_VALUE;
}

/** The same address without the summary marker (so a reload does not count a second tap). */
export function withoutSummaryParam(pathname: string, search: string, hash = ""): string {
  const params = new URLSearchParams(search);
  params.delete(SUMMARY_PARAM);
  const rest = params.toString();
  return `${pathname}${rest ? `?${rest}` : ""}${hash}`;
}

/** Note in this tab that the person arrived from a summary, so their next action can be attributed to it. */
export function rememberFromSummary(store: KeyValueStore | null): void {
  try {
    store?.setItem(FROM_SUMMARY_KEY, "1");
  } catch {
    // ignore
  }
}

/**
 * True once after arriving from a summary: the first action done afterwards in this tab counts as
 * `action_from_summary`; later actions do not.
 */
export function takeFromSummary(store: KeyValueStore | null): boolean {
  try {
    if (store?.getItem(FROM_SUMMARY_KEY) !== "1") return false;
    store.removeItem(FROM_SUMMARY_KEY);
    return true;
  } catch {
    return false;
  }
}

/** True when the error means the database does not have `habit_mark` yet (then try again tomorrow, not now). */
export function isMissingHabitFunction(message: string | null | undefined): boolean {
  if (!message) return false;
  return /habit_mark/.test(message) && /(could not find|does not exist|schema cache)/i.test(message);
}
