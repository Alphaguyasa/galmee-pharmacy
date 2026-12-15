/**
 * The owner's list of common regimens (the one-tap chips on the dose-label form). Pure, so the rules are
 * tested without a screen; the database checks the same bounds again.
 */
import { checkDoseLabel, type DoseField } from "@/lib/galmee/dose-label";
import type { DoseRegimen } from "@/lib/dose-label-form";

export type DosePreset = DoseRegimen & { id: string; active: boolean; sort: number };

/** The preset's stored name: a short, language-free key (the screens always show the sentence instead). */
export function presetName(r: DoseRegimen): string {
  const qty = Number.isInteger(r.qty) ? String(r.qty) : String(Math.round(r.qty * 100) / 100);
  return `${qty} ${r.unit} x${r.timesPerDay} ${r.food}${r.days === null ? "" : ` ${r.days}d`}`.slice(0, 60);
}

/** The first field that is off, using the label's own limits (no patient or note on a preset). */
export function checkRegimen(r: DoseRegimen): Exclude<DoseField, "patient" | "note" | "lang"> | null {
  const bad = checkDoseLabel({ ...r, patient: "-", note: null, lang: "en" });
  return bad === "patient" || bad === "note" || bad === "lang" ? null : bad;
}

/** Same regimen as one already in the list (ignoring `exceptId`, the one being edited). */
export function duplicateOf(list: DosePreset[], r: DoseRegimen, exceptId?: string): DosePreset | null {
  return (
    list.find(
      (p) =>
        p.id !== exceptId &&
        p.qty === r.qty &&
        p.unit === r.unit &&
        p.timesPerDay === r.timesPerDay &&
        p.food === r.food &&
        p.days === r.days,
    ) ?? null
  );
}

/** Shown ones first in their order, hidden ones after. */
export function orderPresets(list: DosePreset[]): { shown: DosePreset[]; hidden: DosePreset[] } {
  const bySort = [...list].sort((a, b) => a.sort - b.sort);
  return { shown: bySort.filter((p) => p.active), hidden: bySort.filter((p) => !p.active) };
}

/** The sort value that puts a new preset after every existing one (sort steps of 10, max 10000). */
export function nextSort(list: DosePreset[]): number {
  return Math.min(10000, list.reduce((m, p) => Math.max(m, p.sort), 0) + 10);
}

/**
 * Moves one shown regimen up or down on the label form. Returns the new sort value of every shown regimen whose
 * value changes (shown ones are renumbered 10, 20, 30 ... in the new order); empty when it cannot move.
 */
export function moveSorts(list: DosePreset[], id: string, dir: "up" | "down"): { id: string; sort: number }[] {
  const { shown } = orderPresets(list);
  const i = shown.findIndex((p) => p.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= shown.length) return [];
  const order = [...shown];
  [order[i], order[j]] = [order[j], order[i]];
  return order.map((p, k) => ({ p, sort: (k + 1) * 10 })).filter(({ p, sort }) => p.sort !== sort).map(({ p, sort }) => ({ id: p.id, sort }));
}

