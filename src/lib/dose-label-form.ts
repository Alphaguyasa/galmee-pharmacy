/**
 * The dose-label form at the counter: where its fields start, and what a
 * one-tap regimen changes. Pure, so the rules are tested without a screen.
 */
import type { DoseLang, DoseUnit, FoodRelation } from "@/lib/galmee/dose-label";

export type DoseForm = {
  patient: string;
  qty: number;
  unit: DoseUnit;
  timesPerDay: number;
  food: FoodRelation;
  days: number | null;
  note: string;
  lang: DoseLang;
};

export type DoseRegimen = { qty: number; unit: DoseUnit; timesPerDay: number; food: FoodRelation; days: number | null };

/** The dose unit that fits how the medicine is sold: a strip or pack is taken by the tablet, a bottle by the ml. */
export function defaultDoseUnit(itemUnit: string): DoseUnit {
  switch (itemUnit) {
    case "sachet":
      return "sachet";
    case "bottle":
      return "ml";
    case "inhaler":
      return "puff";
    case "tube":
      return "application";
    default:
      return "tablet";
  }
}

/** A saved label opens as it was saved; a new one starts from the sale's customer and a common regimen. */
export function initialDoseForm(x: {
  saved: (DoseRegimen & { patient: string; note: string | null; lang: DoseLang }) | null;
  customerName: string | null;
  itemUnit: string;
  lang: DoseLang;
}): DoseForm {
  if (x.saved) {
    const { patient, note, lang, ...regimen } = x.saved;
    return { ...regimen, patient, note: note ?? "", lang };
  }
  return {
    patient: x.customerName?.trim() ?? "",
    qty: 1,
    unit: defaultDoseUnit(x.itemUnit),
    timesPerDay: 3,
    food: "after",
    days: 5,
    note: "",
    lang: x.lang,
  };
}

/** A regimen chip fills the five dose fields; who it is for, the note and the language stay as typed. */
export function applyRegimen(form: DoseForm, r: DoseRegimen): DoseForm {
  return { ...form, qty: r.qty, unit: r.unit, timesPerDay: r.timesPerDay, food: r.food, days: r.days };
}

/** Whether the form already holds this regimen, so its chip shows as chosen. */
export function sameRegimen(form: DoseForm, r: DoseRegimen): boolean {
  return form.qty === r.qty && form.unit === r.unit && form.timesPerDay === r.timesPerDay && form.food === r.food && form.days === r.days;
}
