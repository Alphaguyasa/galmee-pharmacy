/**
 * Course-quantity calculator for the till: how much to sell for a full course.
 *
 * "1 tablet, 3 times a day, 7 days" is 21 tablets. When the medicine is sold by
 * the strip or pack, the tablets are rounded up to whole strips and the spare
 * tablets are shown, so the part-strip arithmetic is never done in the head.
 *
 * Limits match the dose-label checks (DOSE_LIMITS), so a course worked out here
 * can later be printed on a dose sticker without being refused.
 */
import { DOSE_LIMITS } from "@/lib/galmee/dose-label";

/** Units sold one dose-unit at a time: one tablet, one sachet, one piece. */
const SINGLE_UNITS = ["tablet", "sachet", "piece"] as const;
/** Units that hold several tablets: the counter says how many are in one. */
const PACK_UNITS = ["strip", "pack"] as const;

export type CourseKind = "single" | "pack" | null;

/** Whether the calculator applies to an item sold in this unit. Liquids, tubes and inhalers do not count by dose. */
export function courseKind(unit: string): CourseKind {
  if ((SINGLE_UNITS as readonly string[]).includes(unit)) return "single";
  if ((PACK_UNITS as readonly string[]).includes(unit)) return "pack";
  return null;
}

export const PACK_SIZE_MAX = 1000;

export type CourseInput = {
  /** Tablets (or sachets) per dose; halves allowed. */
  perDose: number;
  timesPerDay: number;
  days: number;
  /** Tablets in one strip or pack; 1 for items sold singly. */
  packSize: number;
};

export type CourseField = "perDose" | "times" | "days" | "packSize";

export type CourseResult =
  | {
      ok: true;
      /** Tablets (or sachets) the whole course needs, rounded up to whole ones. */
      doses: number;
      /** Quantity to sell, in the item's own unit. */
      sellQty: number;
      /** Tablets left over in the last strip or pack. */
      spare: number;
    }
  | { ok: false; field: CourseField };

/** Rounds away float noise such as 0.1 * 3 before rounding up. */
function ceilClean(x: number) {
  return Math.ceil(Math.round(x * 1e6) / 1e6);
}

export function courseQuantity(x: CourseInput): CourseResult {
  if (!Number.isFinite(x.perDose) || x.perDose <= 0 || x.perDose > DOSE_LIMITS.qtyMax) return { ok: false, field: "perDose" };
  if (!Number.isInteger(x.timesPerDay) || x.timesPerDay < DOSE_LIMITS.timesMin || x.timesPerDay > DOSE_LIMITS.timesMax) return { ok: false, field: "times" };
  if (!Number.isInteger(x.days) || x.days < DOSE_LIMITS.daysMin || x.days > DOSE_LIMITS.daysMax) return { ok: false, field: "days" };
  if (!Number.isInteger(x.packSize) || x.packSize < 1 || x.packSize > PACK_SIZE_MAX) return { ok: false, field: "packSize" };

  const doses = ceilClean(x.perDose * x.timesPerDay * x.days);
  const sellQty = ceilClean(doses / x.packSize);
  return { ok: true, doses, sellQty, spare: sellQty * x.packSize - doses };
}

/** Reads a number typed at the counter: "1.5", "1,5" and "½" all mean one and a half. Empty or junk gives NaN. */
export function parseCounterNumber(raw: string): number {
  const s = raw.trim().replace(/\s+/g, "").replace(",", ".").replace("½", ".5");
  if (!/^\d*\.?\d+$/.test(s)) return Number.NaN;
  return Number(s);
}
