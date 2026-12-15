/**
 * The dose a cashier worked out with the course calculator ("1 tablet, 3 times a day, 5 days") is remembered on this
 * phone for the sale it went into, so the dose sticker for that line starts from it instead of a guess. Only on this
 * device, only for a day, never sent anywhere; if storage is unavailable the sticker simply starts as before.
 */
import { DOSE_LIMITS } from "@/lib/galmee/dose-label";

export type Course = { perDose: number; timesPerDay: number; days: number };
type Stored = { at: number; items: Record<string, Course> };

const PREFIX = "galmee.course.";
const KEEP_MS = 24 * 60 * 60 * 1000;

export const courseKey = (saleId: string) => `${PREFIX}${saleId}`;

/** A course the sticker can show: the calculator allows more than a sticker holds, so out-of-range ones are dropped. */
export function validCourse(c: unknown): c is Course {
  if (!c || typeof c !== "object") return false;
  const { perDose, timesPerDay, days } = c as Record<string, unknown>;
  return (
    typeof perDose === "number" && perDose > 0 && perDose <= DOSE_LIMITS.qtyMax && Number.isInteger(perDose * 2) &&
    typeof timesPerDay === "number" && Number.isInteger(timesPerDay) && timesPerDay >= DOSE_LIMITS.timesMin && timesPerDay <= DOSE_LIMITS.timesMax &&
    typeof days === "number" && Number.isInteger(days) && days >= DOSE_LIMITS.daysMin && days <= DOSE_LIMITS.daysMax
  );
}

export function encodeCourses(items: Record<string, Course>, now: number): string | null {
  const kept = Object.fromEntries(Object.entries(items).filter(([, c]) => validCourse(c)));
  return Object.keys(kept).length === 0 ? null : JSON.stringify({ at: now, items: kept } satisfies Stored);
}

/** The remembered course for one item of a sale, or null (none, too old, or unreadable). */
export function decodeCourse(raw: string | null, itemId: string, now: number): Course | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Stored;
    if (typeof s?.at !== "number" || now - s.at > KEEP_MS || now < s.at - 60_000) return null;
    const c = s.items?.[itemId];
    return validCourse(c) ? c : null;
  } catch {
    return null;
  }
}

/** Old entries are removed so the phone does not collect them. */
export function expiredKeys(entries: [string, string | null][], now: number): string[] {
  return entries
    .filter(([k]) => k.startsWith(PREFIX))
    .filter(([, v]) => {
      try {
        const at = (JSON.parse(v ?? "") as Stored).at;
        return typeof at !== "number" || now - at > KEEP_MS;
      } catch {
        return true;
      }
    })
    .map(([k]) => k);
}

export function rememberCourses(saleId: string, items: Record<string, Course>): void {
  try {
    const now = Date.now();
    const all: [string, string | null][] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) all.push([k, localStorage.getItem(k)]);
    }
    for (const k of expiredKeys(all, now)) localStorage.removeItem(k);
    const value = encodeCourses(items, now);
    if (value) localStorage.setItem(courseKey(saleId), value);
  } catch {
    // private window or storage switched off: the sticker starts from the common regimen, as before
  }
}

export function recallCourse(saleId: string, itemId: string): Course | null {
  try {
    return decodeCourse(localStorage.getItem(courseKey(saleId)), itemId, Date.now());
  } catch {
    return null;
  }
}
