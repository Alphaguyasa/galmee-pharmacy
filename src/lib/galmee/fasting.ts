/**
 * Galmee kit: fasting seasons and iftar times, for the apps' demand hints and the message sender's timing.
 *
 * Self-contained (only ./eth-calendar and ./holidays), so every Galmee app copies src/lib/galmee unchanged.
 *
 * - Abiy Tsom (the Great Lent): 55 days, the Monday 55 days before Fasika through the Saturday before it. Exact.
 * - Filseta (the fast of the Assumption): Nehase 1-15. Exact, from the Ethiopian date.
 * - Ramadan: follows the moon, so its first day comes from a yearly table and it ends the day before Eid al-Fitr
 *   (holidays.ts). `expected` stays true until the last day has passed. A year outside the table has no Ramadan
 *   listed, never a guess.
 * - Wednesdays and Fridays are Orthodox fasting days, except in the 50 days from Fasika to Pentecost and when
 *   Genna or Timket falls on one.
 * - Iftar is sunset in Addis Ababa, computed (sunrise equation, 0.833 degrees below the horizon). The message
 *   sender sends an evening summary 45 minutes after iftar in Ramadan for businesses that chose the Islamic
 *   observance calendar, and nothing from 03:30 to 05:30 or in the hour before iftar.
 *
 * All days are Addis Ababa calendar days as YYYY-MM-DD; times are Addis Ababa clock times (UTC+3, no DST).
 */
import { ethToIso, isoToEth, isoToJdn, jdnToIso, weekdayIndex, type EthLang } from "./eth-calendar";
import { fasikaDay, holidayDay } from "./holidays";

export type FastCode = "abiy_tsom" | "filseta" | "ramadan";

export type FastWindow = {
  code: FastCode;
  kind: "orthodox" | "muslim";
  /** First fasting day, YYYY-MM-DD. */
  fromDay: string;
  /** Last fasting day (inclusive), YYYY-MM-DD. */
  toDay: string;
  /** true while the dates still depend on the moon being sighted. */
  expected: boolean;
};

export const FAST_NAMES: Record<FastCode, Record<EthLang, string>> = {
  abiy_tsom: { en: "Great Lent (Abiy Tsom)", am: "ዐቢይ ጾም", om: "Soomni Guddaa" },
  filseta: { en: "Fast of the Assumption (Filseta)", am: "የፍልሰታ ጾም", om: "Soomni Filsataa" },
  ramadan: { en: "Ramadan", am: "ረመዳን", om: "Ramadaana" },
};

/**
 * First day of Ramadan as observed in Ethiopia (Gregorian year it starts in). Extend each year once announced;
 * it must agree with MUSLIM_HOLIDAYS.eid_al_fitr (Ramadan ends the day before Eid) and last 29 or 30 days.
 */
export const RAMADAN_START: Readonly<Record<number, string>> = {
  2025: "2025-03-01",
  2026: "2026-02-18",
  2027: "2027-02-08",
  2028: "2028-01-28",
  2029: "2029-01-16",
};

const addDays = (iso: string, days: number) => jdnToIso(isoToJdn(iso) + days);
const ADDIS = { lat: 9.03, lon: 38.74 };
const RAD = Math.PI / 180;

/** Every fasting window that starts in a Gregorian year, soonest first. */
export function fastsForYear(year: number, today?: string): FastWindow[] {
  const easter = fasikaDay(year);
  const list: FastWindow[] = [
    { code: "abiy_tsom", kind: "orthodox", fromDay: addDays(easter, -55), toDay: addDays(easter, -1), expected: false },
  ];
  // Nehase falls in August of this Gregorian year: the Ethiopian year that began the September before.
  const nehaseYear = year - 8;
  list.push({
    code: "filseta",
    kind: "orthodox",
    fromDay: ethToIso({ year: nehaseYear, month: 12, day: 1 }),
    toDay: ethToIso({ year: nehaseYear, month: 12, day: 15 }),
    expected: false,
  });
  const start = RAMADAN_START[year];
  const eid = holidayDay("eid_al_fitr", year);
  if (start && eid) {
    const toDay = addDays(eid, -1);
    list.push({ code: "ramadan", kind: "muslim", fromDay: start, toDay, expected: today === undefined || toDay >= today });
  }
  return list.sort((a, b) => (a.fromDay < b.fromDay ? -1 : a.fromDay > b.fromDay ? 1 : 0));
}

/** Fasting windows that overlap `fromDay`..`toDay` (inclusive), across year boundaries. */
export function fastsBetween(fromDay: string, toDay: string, today?: string): FastWindow[] {
  if (fromDay > toDay) return [];
  const out: FastWindow[] = [];
  for (let y = Number(fromDay.slice(0, 4)) - 1; y <= Number(toDay.slice(0, 4)); y++) {
    if (y < 1900 || y > 2099) continue;
    for (const w of fastsForYear(y, today)) if (w.fromDay <= toDay && w.toDay >= fromDay) out.push(w);
  }
  return out;
}

/** The fasting windows a day falls in (usually none or one; Ramadan and Abiy Tsom can overlap). */
export function fastsOn(day: string, today?: string): FastWindow[] {
  return fastsBetween(day, day, today);
}

/** Fasting windows that start in an Ethiopian year (Meskerem 1 to Pagume), e.g. 2019 = September 2026 to September 2027. */
export function fastsForEthYear(ethYear: number, today?: string): FastWindow[] {
  const first = ethToIso({ year: ethYear, month: 1, day: 1 });
  const last = addDays(ethToIso({ year: ethYear + 1, month: 1, day: 1 }), -1);
  return fastsBetween(first, last, today).filter((w) => w.fromDay >= first && w.fromDay <= last);
}

/**
 * Orthodox Wednesday/Friday fast: every Wednesday and Friday except from Fasika through Pentecost (49 days after
 * Fasika) and when Genna or Timket falls on that day.
 */
export function isWedFriFast(day: string): boolean {
  const wd = weekdayIndex(day); // Monday = 0
  if (wd !== 2 && wd !== 4) return false;
  const year = Number(day.slice(0, 4));
  const easter = fasikaDay(year);
  if (day >= easter && day <= addDays(easter, 49)) return false;
  const e = isoToEth(day);
  if (day.slice(5) === "01-07") return false; // Genna
  if (e.month === 5 && e.day === 11) return false; // Timket
  return true;
}

/** Sunset in Addis Ababa on a day, as minutes after local midnight (rounded to the minute). */
export function sunsetMinutes(day: string): number {
  const n = isoToJdn(day) - 2451545; // days since J2000.0 noon
  const jStar = n - ADDIS.lon / 360; // mean solar noon
  const m = (((357.5291 + 0.98560028 * jStar) % 360) + 360) % 360;
  const c = 1.9148 * Math.sin(m * RAD) + 0.02 * Math.sin(2 * m * RAD) + 0.0003 * Math.sin(3 * m * RAD);
  const lambda = (m + c + 180 + 102.9372) % 360;
  const transit = 2451545 + jStar + 0.0053 * Math.sin(m * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDecl = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDecl = Math.cos(Math.asin(sinDecl));
  const cosHour = (Math.sin(-0.833 * RAD) - Math.sin(ADDIS.lat * RAD) * sinDecl) / (Math.cos(ADDIS.lat * RAD) * cosDecl);
  const set = transit + Math.acos(cosHour) / RAD / 360; // Julian date (UTC)
  const utcMinutes = (set - (isoToJdn(day) - 0.5)) * 1440; // minutes after this day's UTC midnight
  return Math.round(utcMinutes + 180);
}

/** Minutes after midnight as "HH:MM". */
export function clock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export type RamadanDay = {
  day: string;
  /** Iftar (sunset), "HH:MM" Addis Ababa. */
  iftar: string;
  /** Earliest time for the evening summary: iftar + 45 minutes. */
  summaryFrom: string;
  /** No scheduled message from here until iftar (the hour before iftar). */
  quietFrom: string;
  expected: boolean;
};

/** Iftar timing for a Ramadan day, or null when the day is not in a known Ramadan. */
export function ramadanDay(day: string, today?: string): RamadanDay | null {
  const w = fastsOn(day, today).find((f) => f.code === "ramadan");
  if (!w) return null;
  const sunset = sunsetMinutes(day);
  return { day, iftar: clock(sunset), summaryFrom: clock(sunset + 45), quietFrom: clock(sunset - 60), expected: w.expected };
}

/** Every Ramadan day with its iftar timing for a Gregorian year (empty outside the table). */
export function ramadanTimetable(year: number, today?: string): RamadanDay[] {
  const w = fastsForYear(year, today).find((f) => f.code === "ramadan");
  if (!w) return [];
  const out: RamadanDay[] = [];
  for (let j = isoToJdn(w.fromDay); j <= isoToJdn(w.toDay); j++) out.push(ramadanDay(jdnToIso(j), today)!);
  return out;
}

/** The fixed suhur window in which nothing scheduled is sent during Ramadan. */
export const SUHUR_QUIET = { from: "03:30", to: "05:30" } as const;
