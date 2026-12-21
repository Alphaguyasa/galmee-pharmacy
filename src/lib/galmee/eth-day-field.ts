/**
 * One day picked in the Ethiopian calendar, sent as a Gregorian day: the logic behind `EthDayField`.
 * Strings live here in am/om/en so the component needs no message files (other Galmee apps copy src/lib/galmee
 * and src/components/galmee unchanged).
 */
import { shiftDay, type EthLang } from "./eth-calendar";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export type DayFieldStrings = { pick: string; clear: string; from: (d: string) => string; to: (d: string) => string };

const STRINGS: Record<EthLang, DayFieldStrings> = {
  en: { pick: "Pick a day", clear: "No day", from: (d) => `Pick ${d} or later.`, to: (d) => `Pick ${d} or earlier.` },
  am: { pick: "ቀን ይምረጡ", clear: "ቀን አያስፈልግም", from: (d) => `${d} ወይም ከዚያ በኋላ ይምረጡ።`, to: (d) => `${d} ወይም ከዚያ በፊት ይምረጡ።` },
  om: { pick: "Guyyaa filadhu", clear: "Guyyaa malee", from: (d) => `${d} ykn sana booda filadhu.`, to: (d) => `${d} ykn sana dura filadhu.` },
};

export function dayFieldStrings(lang: string): DayFieldStrings {
  return STRINGS[lang as EthLang] ?? STRINGS.en;
}

export const isIsoDay = (v: string | null | undefined): v is string => typeof v === "string" && ISO.test(v);

/** The day the field starts on: the given one, else (when required) `min`, `max` or today, else empty. */
export function startDay(opts: { value?: string | null; required: boolean; min?: string; max?: string; today: string }): string {
  if (isIsoDay(opts.value)) return opts.value;
  if (!opts.required) return "";
  if (isIsoDay(opts.min) && opts.today < opts.min) return opts.min;
  if (isIsoDay(opts.max) && opts.today > opts.max) return opts.max;
  return opts.today;
}

/** "early" when before `min`, "late" when after `max`, else null. */
export function dayOutOfRange(day: string, min?: string, max?: string): "early" | "late" | null {
  if (!isIsoDay(day)) return null;
  if (isIsoDay(min) && day < min) return "early";
  if (isIsoDay(max) && day > max) return "late";
  return null;
}

/** The year list runs from the later of today+1 year and `max` back, so a future day across the new year can be picked. */
export function yearAnchor(today: string, max?: string): string {
  return isIsoDay(max) ? max : shiftDay(today, 366);
}
