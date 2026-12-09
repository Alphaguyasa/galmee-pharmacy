/**
 * Galmee kit: "close the day" and the closed-day grid.
 *
 * Mirrors the core table `day_closures` (one row per business per Addis Ababa business day) and its RPC
 * `day_close(p_day)`. Any member of the business may close today's book, or yesterday's and the day before's the
 * next morning; older days cannot be closed afterwards. Closing twice keeps the first close.
 *
 * The grid shows the book as history the owner owns: a closed day is a tick, a day that was not closed is grey,
 * never red, and there is no "streak lost" wording anywhere.
 *
 * Self-contained (only ./eth-calendar), so every Galmee app copies src/lib/galmee unchanged.
 */
import { addisDay, isoToEth, shiftDay, weekdayIndex, type EthLang } from "./eth-calendar";

/** How many days back a day can still be closed (today = 0). Same bound as the database. */
export const LATE_CLOSE_DAYS = 2;

export type DayClosure = { day: string; closedAt: string };

export type DayState =
  /** the book of that day was closed */
  | "closed"
  /** a past day that was not closed: shown grey */
  | "notClosed"
  /** today, not closed yet */
  | "today"
  /** after today, or before the business started using the app: shown empty */
  | "none";

export type GridCell = { day: string; state: DayState; closedAt: string | null; ethDay: number };

export type ClosedDayGrid = {
  /** Monday-first weeks, oldest first; the last week holds today. */
  weeks: GridCell[][];
  /** Days counted in the summary: past days since the start, plus today once it is closed. */
  counted: number;
  closed: number;
  /** Days that can still be closed now, newest first (today first when it is open). */
  closable: string[];
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Rows from `day_closures` (or the RPC) to closures; bad rows are dropped. */
export function toClosures(rows: unknown): DayClosure[] {
  if (!Array.isArray(rows)) return [];
  const out: DayClosure[] = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const day = (r as Record<string, unknown>).business_date;
    const at = (r as Record<string, unknown>).closed_at;
    if (typeof day === "string" && ISO_DAY.test(day) && typeof at === "string" && !Number.isNaN(Date.parse(at))) {
      out.push({ day, closedAt: at });
    }
  }
  return out;
}

/** The first day the grid asks the database for. */
export function gridStart(today: string, weeks: number): string {
  return shiftDay(today, -weekdayIndex(today) - 7 * (Math.max(1, weeks) - 1));
}

/**
 * The closed-day grid for the `weeks` weeks ending with today's week.
 * `since` (optional) is the first day the business used the app; earlier days are left empty, not grey.
 */
export function closedDayGrid({
  today,
  closures,
  weeks = 4,
  since,
}: {
  today: string;
  closures: readonly DayClosure[];
  weeks?: number;
  since?: string | null;
}): ClosedDayGrid {
  const byDay = new Map<string, string>();
  for (const c of closures) if (!byDay.has(c.day) || c.closedAt < byDay.get(c.day)!) byDay.set(c.day, c.closedAt);
  const start = gridStart(today, weeks);
  const first = since && ISO_DAY.test(since) ? since : null;
  const out: GridCell[][] = [];
  let counted = 0;
  let closed = 0;
  for (let w = 0; w < Math.max(1, weeks); w++) {
    const row: GridCell[] = [];
    for (let d = 0; d < 7; d++) {
      const day = shiftDay(start, w * 7 + d);
      const at = byDay.get(day) ?? null;
      let state: DayState;
      if (day > today || (first && day < first && !at)) state = "none";
      else if (at) state = "closed";
      else if (day === today) state = "today";
      else state = "notClosed";
      if (state === "closed" || state === "notClosed") counted++;
      if (state === "closed") closed++;
      row.push({ day, state, closedAt: at, ethDay: isoToEth(day).day });
    }
    out.push(row);
  }
  return { weeks: out, counted, closed, closable: closableDays(today, closures, first) };
}

/** Days that can still be closed: today and up to LATE_CLOSE_DAYS back, not closed, not before `since`. */
export function closableDays(today: string, closures: readonly DayClosure[], since?: string | null): string[] {
  const done = new Set(closures.map((c) => c.day));
  const out: string[] = [];
  for (let i = 0; i <= LATE_CLOSE_DAYS; i++) {
    const day = shiftDay(today, -i);
    if (since && day < since) break;
    if (!done.has(day)) out.push(day);
  }
  return out;
}

/** "20:14" in Addis Ababa time. */
export function addisClock(iso: string): string {
  const t = new Date(Date.parse(iso) + 3 * 3600_000);
  return `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
}

/** Today in Addis Ababa (re-exported so screens import one module). */
export const businessToday = addisDay;

/** Result of a close attempt, as the app's server action returns it. */
export type CloseDayResult = { ok: true; day: string; closedAt: string } | { ok: false; code: "too_late" | "generic" };

/** Database error -> result code. */
export function closeErrorCode(message: string | null | undefined): "too_late" | "generic" {
  return message && message.includes("day_out_of_range") ? "too_late" : "generic";
}

type Strings = {
  title: string;
  intro: string;
  closeToday: string;
  closeDay: (dayLabel: string) => string;
  closing: string;
  closedToday: (time: string) => string;
  summary: (closed: number, counted: number) => string;
  none: string;
  legendClosed: string;
  legendNotClosed: string;
  legendToday: string;
  cellClosed: (dayLabel: string, time: string) => string;
  cellNotClosed: (dayLabel: string) => string;
  cellToday: (dayLabel: string) => string;
  weekdays: readonly string[];
  error: string;
  tooLate: string;
  offline: string;
};

export const DAY_CLOSE_STRINGS: Record<EthLang, Strings> = {
  en: {
    title: "Closed days",
    intro: "Close the day when the counter closes. Each tick is a day whose book is complete.",
    closeToday: "Close today's book",
    closeDay: (d) => `Close the book of ${d}`,
    closing: "Closing…",
    closedToday: (t) => `Today's book is closed (${t}).`,
    summary: (c, n) => `${c} of the last ${n} days closed`,
    none: "No days to show yet.",
    legendClosed: "Closed",
    legendNotClosed: "Not closed",
    legendToday: "Today",
    cellClosed: (d, t) => `${d}: closed at ${t}`,
    cellNotClosed: (d) => `${d}: not closed`,
    cellToday: (d) => `${d}: today, not closed yet`,
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    error: "The day could not be closed. Try again.",
    tooLate: "That day can no longer be closed.",
    offline: "No connection. Close the day when you are back online.",
  },
  am: {
    title: "የተዘጉ ቀናት",
    intro: "ሱቁ ሲዘጋ ቀኑን ይዝጉ። እያንዳንዱ ምልክት ሂሳቡ የተሟላበት ቀን ነው።",
    closeToday: "የዛሬውን ሂሳብ ዝጋ",
    closeDay: (d) => `የ${d} ሂሳብ ዝጋ`,
    closing: "እየተዘጋ ነው…",
    closedToday: (t) => `የዛሬው ሂሳብ ተዘግቷል (${t})።`,
    summary: (c, n) => `ካለፉት ${n} ቀናት ${c} ተዘግተዋል`,
    none: "ገና የሚታይ ቀን የለም።",
    legendClosed: "ተዘግቷል",
    legendNotClosed: "አልተዘጋም",
    legendToday: "ዛሬ",
    cellClosed: (d, t) => `${d}: በ${t} ተዘግቷል`,
    cellNotClosed: (d) => `${d}: አልተዘጋም`,
    cellToday: (d) => `${d}: ዛሬ፣ ገና አልተዘጋም`,
    weekdays: ["ሰኞ", "ማክ", "ረቡ", "ሐሙ", "ዓር", "ቅዳ", "እሁ"],
    error: "ቀኑ መዘጋት አልቻለም። እንደገና ይሞክሩ።",
    tooLate: "ያ ቀን ከእንግዲህ መዘጋት አይችልም።",
    offline: "ግንኙነት የለም። ሲመለስ ቀኑን ይዝጉ።",
  },
  om: {
    title: "Guyyoota cufaman",
    intro: "Yeroo daldalli cufamu guyyaa cufi. Mallattoon hundi guyyaa herregni isaa guutuu ta'e dha.",
    closeToday: "Herrega har'aa cufi",
    closeDay: (d) => `Herrega ${d} cufi`,
    closing: "Cufamaa jira…",
    closedToday: (t) => `Herregni har'aa cufameera (${t}).`,
    summary: (c, n) => `Guyyoota ${n} darban keessaa ${c} cufamaniiru`,
    none: "Ammaaf guyyaan agarsiifamu hin jiru.",
    legendClosed: "Cufame",
    legendNotClosed: "Hin cufamne",
    legendToday: "Har'a",
    cellClosed: (d, t) => `${d}: sa'aa ${t} cufame`,
    cellNotClosed: (d) => `${d}: hin cufamne`,
    cellToday: (d) => `${d}: har'a, ammas hin cufamne`,
    weekdays: ["Wix", "Kib", "Rob", "Kam", "Jim", "San", "Dil"],
    error: "Guyyaan cufamuu hin dandeenye. Irra deebi'ii yaali.",
    tooLate: "Guyyaan sun kana booda cufamuu hin danda'u.",
    offline: "Walqunnamtiin hin jiru. Yeroo deebi'u guyyaa cufi.",
  },
};
