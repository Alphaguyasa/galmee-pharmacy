/**
 * Galmee kit: the "holiday ahead" checklist an owner receives three weeks before a feast.
 *
 * Pure functions, no database access: the daily job passes in the holiday, last year's window
 * (`samePeriodLastYear`) and the business's own figures for that window (an app adapter reads them
 * from the app's sales views), and gets back the message text for the notifications queue.
 *
 * Rules:
 * - Show "last year you sold ..." only where the window has data. With no rows the message says so
 *   plainly and still reminds the owner to check holiday stock early. Never invent figures.
 * - Item names come from the business's own records: they are trimmed, cleaned of control
 *   characters, shortened and HTML-escaped before they reach Telegram.
 * - The text stays well under Telegram's 4096-character limit.
 *
 * Self-contained (only ./eth-calendar and ./holidays), so every Galmee app copies src/lib/galmee unchanged.
 */
import { formatEthDay, formatEthRange, isoToJdn, type EthLang } from "./eth-calendar";
import { HOLIDAY_NAMES, HOLIDAY_STRINGS, holidaysBetween, samePeriodLastYear, upcomingHolidays, type Holiday, type HolidayCode, type HolidayWindow } from "./holidays";

/** One item's total in last year's window, as an app adapter reads it (sum of quantity sold). */
export type HolidayHistoryRow = { name: string; qty: number; unit?: string };

export type HolidayChecklistItem = { name: string; qty: number; unit?: string };

export type HolidayChecklist = {
  code: HolidayCode;
  holidayDay: string;
  lastYearDay: string;
  daysAway: number;
  hasHistory: boolean;
  items: HolidayChecklistItem[];
  /** Items with sales in the window that did not fit in the list. */
  more: number;
  /** Telegram HTML text for the notifications queue. */
  text: string;
};

export const DEFAULT_LEAD_DAYS = 21;
export const MAX_ITEMS = 8;
const MAX_NAME = 60;
const MAX_UNIT = 12;
export const MAX_TEXT = 3500;

type Strings = {
  /** Heading of the on-screen card. */
  cardTitle: string;
  title: string;
  intro: string;
  more: string;
  tail: string;
  noHistory: string;
  noHistoryTail: string;
  brand: string;
};

export const CHECKLIST_STRINGS: Record<EthLang, Strings> = {
  en: {
    cardTitle: "Getting ready for {holiday}",
    title: "{holiday} is in {n} days ({date})",
    intro: "Around last year's {holiday} ({range}) these sold most:",
    more: "+ {n} more",
    tail: "Check stock and prices for these before the rush.",
    noHistory: "No sales are recorded around last year's {holiday} yet. Next year this message will show your own numbers.",
    noHistoryTail: "Check your usual holiday stock early.",
    brand: "Galmee",
  },
  am: {
    cardTitle: "ለ{holiday} ዝግጅት",
    title: "{holiday} ከ{n} ቀን በኋላ ነው ({date})",
    intro: "ባለፈው ዓመት {holiday} አካባቢ ({range}) በብዛት የተሸጡት፦",
    more: "+ ሌሎች {n} ዕቃዎች",
    tail: "ከበዓሉ ግርግር በፊት የእነዚህን ክምችትና ዋጋ ያረጋግጡ።",
    noHistory: "ባለፈው ዓመት {holiday} አካባቢ የተመዘገበ ሽያጭ ገና የለም። በሚቀጥለው ዓመት ይህ መልዕክት የራስዎን ቁጥሮች ያሳያል።",
    noHistoryTail: "የተለመደውን የበዓል ክምችት ቀድመው ያረጋግጡ።",
    brand: "ገልሜ",
  },
  om: {
    cardTitle: "Qophii {holiday}",
    title: "{holiday} guyyaa {n} booda ({date})",
    intro: "Bara darbe naannoo {holiday} ({range}) kanneen baay'inaan gurguraman:",
    more: "+ meeshaalee biroo {n}",
    tail: "Yeroo ayyaanaa dura kuusaa fi gatii isaanii mirkaneeffadhaa.",
    noHistory: "Bara darbe naannoo {holiday} gurgurtaan galmaa'e ammaaf hin jiru. Bara dhufu ergaan kun lakkoofsa keessan ni agarsiisa.",
    noHistoryTail: "Kuusaa ayyaanaa keessan dafaa mirkaneeffadhaa.",
    brand: "Galmee",
  },
};

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function fillChecklist(template: string, vars: Record<string, string | number>): string {
  return fill(template, vars);
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function cleanText(s: unknown, max: number): string {
  if (typeof s !== "string") return "";
  // Control characters (incl. newlines) would break the one-line-per-item layout.
  const flat = s.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : flat;
}

function formatQty(qty: number): string {
  const rounded = Math.round(qty * 100) / 100;
  return rounded.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/**
 * Holidays to send a checklist for today: those exactly `leadDays` ahead. The daily job runs once a day,
 * so each holiday is picked on one day only; the server side keeps its own "already sent" guard for reruns.
 */
export function holidaysDueForChecklist(today: string, leadDays = DEFAULT_LEAD_DAYS): Holiday[] {
  if (!Number.isInteger(leadDays) || leadDays < 1 || leadDays > 60) throw new RangeError("lead_out_of_range");
  const target = isoToJdn(today) + leadDays;
  return upcomingHolidays(today, leadDays).filter((h) => isoToJdn(h.day) === target);
}

/**
 * Last year's rows, merged by name (case and spacing ignored), invalid or zero quantities dropped,
 * largest quantity first (ties by name), cut to `max`.
 */
export function summarizeHistory(rows: readonly HolidayHistoryRow[], max = MAX_ITEMS): { items: HolidayChecklistItem[]; more: number } {
  if (!Number.isInteger(max) || max < 1 || max > 20) throw new RangeError("max_out_of_range");
  const merged = new Map<string, HolidayChecklistItem>();
  for (const r of rows) {
    const name = cleanText(r?.name, MAX_NAME);
    const qty = Number(r?.qty);
    if (!name || !Number.isFinite(qty) || qty <= 0) continue;
    const unit = cleanText(r.unit, MAX_UNIT) || undefined;
    const key = `${name.toLocaleLowerCase()}|${unit?.toLocaleLowerCase() ?? ""}`;
    const prev = merged.get(key);
    if (prev) prev.qty += qty;
    else merged.set(key, { name, qty, ...(unit ? { unit } : {}) });
  }
  const all = [...merged.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  return { items: all.slice(0, max), more: Math.max(0, all.length - max) };
}

/** Builds the checklist message for one business and one holiday. */
export function buildHolidayChecklist(input: {
  window: HolidayWindow;
  today: string;
  lang: EthLang;
  tenantName: string;
  rows: readonly HolidayHistoryRow[];
  maxItems?: number;
}): HolidayChecklist {
  const { window: w, today, lang } = input;
  const s = CHECKLIST_STRINGS[lang] ?? CHECKLIST_STRINGS.en;
  const holidayName = HOLIDAY_NAMES[w.code][lang] ?? HOLIDAY_NAMES[w.code].en;
  const daysAway = isoToJdn(w.holidayDay) - isoToJdn(today);
  if (daysAway < 0) throw new RangeError("holiday_in_past");

  const { items, more } = summarizeHistory(input.rows, input.maxItems ?? MAX_ITEMS);
  const hasHistory = items.length > 0;

  const lines: string[] = [
    `<b>${escapeHtml(fill(s.title, { holiday: holidayName, n: daysAway, date: formatEthDay(w.holidayDay, lang) }))}</b>`,
  ];
  const expected = holidaysBetween(w.holidayDay, w.holidayDay, today).some((h) => h.code === w.code && h.expected);
  if (expected) lines.push(escapeHtml(HOLIDAY_STRINGS[lang].moon));
  lines.push("");

  if (hasHistory) {
    lines.push(escapeHtml(fill(s.intro, { holiday: holidayName, range: formatEthRange(w.fromDay, w.toDay, lang) })));
    for (const it of items) lines.push(escapeHtml(`☐ ${it.name}: ${formatQty(it.qty)}${it.unit ? ` ${it.unit}` : ""}`));
    if (more > 0) lines.push(escapeHtml(fill(s.more, { n: more })));
    lines.push("", escapeHtml(s.tail));
  } else {
    lines.push(escapeHtml(fill(s.noHistory, { holiday: holidayName })), "", escapeHtml(s.noHistoryTail));
  }
  lines.push("", escapeHtml(`— ${cleanText(input.tenantName, 80)} · ${s.brand}`));

  let text = lines.join("\n");
  if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT - 1)}…`;
  return { code: w.code, holidayDay: w.holidayDay, lastYearDay: w.lastYearDay, daysAway, hasHistory, items, more, text };
}

/** A notifications-queue row for the checklist (the server adds tenant_id). */
export function checklistNotification(toAddr: string, checklist: HolidayChecklist): { channel: "telegram"; to_addr: string; body: string } {
  const addr = toAddr.trim();
  if (!/^-?\d{1,20}$/.test(addr)) throw new Error("invalid_chat_id");
  return { channel: "telegram", to_addr: addr, body: checklist.text };
}

/**
 * The holiday an owner should be planning for now: the nearest one within `leadDays` whose date last year
 * is known (so "last year" can be read). Season markers count too: the start of the Great Lent changes what sells.
 */
export function nextHolidayToPlan(today: string, leadDays = DEFAULT_LEAD_DAYS): { holiday: Holiday; window: HolidayWindow } | null {
  for (const holiday of upcomingHolidays(today, leadDays)) {
    const window = samePeriodLastYear(holiday.code, Number(holiday.day.slice(0, 4)));
    if (window && window.holidayDay === holiday.day) return { holiday, window };
  }
  return null;
}
