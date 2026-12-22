import "server-only";
import { createClient } from "@/lib/supabase/server";
import { DOSE_UNITS, FOOD_RELATIONS, type DoseField, type DoseLang, type DoseUnit, type FoodRelation } from "@/lib/galmee/dose-label";
import type { DoseRegimen } from "@/lib/dose-label-form";
import { presetName, type DosePreset } from "@/lib/dose-presets";
import { getSession } from "./session";

export type DoseLabelDTO = {
  saleLineId: string;
  patient: string;
  qty: number;
  unit: DoseUnit;
  timesPerDay: number;
  food: FoodRelation;
  days: number | null;
  note: string | null;
  lang: DoseLang;
};

export type DosePresetDTO = {
  id: string;
  qty: number;
  unit: DoseUnit;
  timesPerDay: number;
  food: FoodRelation;
  days: number | null;
};

const asUnit = (u: string): DoseUnit => ((DOSE_UNITS as readonly string[]).includes(u) ? (u as DoseUnit) : "tablet");
const asFood = (f: string): FoodRelation => ((FOOD_RELATIONS as readonly string[]).includes(f) ? (f as FoodRelation) : "any");
const asLang = (l: string): DoseLang => (l === "en" || l === "om" ? l : "am");

/** The saved labels of one sale, by sold line. Row-level security keeps them inside the caller's business. */
export async function listSaleDoseLabels(saleId: string): Promise<Map<string, DoseLabelDTO>> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_dose_labels")
    .select("sale_line_id, patient_name, dose_qty, dose_unit, times_per_day, food_relation, duration_days, note, lang")
    .eq("sale_id", saleId);
  if (error) throw new Error("dose_labels_failed");
  return new Map(
    data.map((r) => [
      r.sale_line_id,
      {
        saleLineId: r.sale_line_id,
        patient: r.patient_name,
        qty: Number(r.dose_qty),
        unit: asUnit(r.dose_unit),
        timesPerDay: r.times_per_day,
        food: asFood(r.food_relation),
        days: r.duration_days,
        note: r.note,
        lang: asLang(r.lang),
      },
    ]),
  );
}

async function readPresets(): Promise<DosePresetDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_dose_presets")
    .select("id, dose_qty, dose_unit, times_per_day, food_relation, duration_days")
    .eq("active", true)
    .order("sort")
    .order("created_at");
  if (error) throw new Error("dose_presets_failed");
  return data.map((r) => ({
    id: r.id,
    qty: Number(r.dose_qty),
    unit: asUnit(r.dose_unit),
    timesPerDay: r.times_per_day,
    food: asFood(r.food_relation),
    days: r.duration_days,
  }));
}

/**
 * The one-tap regimens for the label form. A business with none gets the common ones added once
 * (the database does nothing when it already has presets, active or not).
 */
export async function listDosePresets(): Promise<DosePresetDTO[]> {
  await getSession();
  const presets = await readPresets();
  if (presets.length > 0) return presets;
  const supabase = await createClient();
  const { data: added, error } = await supabase.rpc("ph_seed_dose_presets");
  if (error || !added) return presets;
  return readPresets();
}

export type SetDoseLabelResult = { ok: true } | { ok: false; code: DoseField | "notFound" | "generic" };

export async function setDoseLabel(input: {
  saleLineId: string;
  patient: string;
  qty: number;
  unit: DoseUnit;
  timesPerDay: number;
  food: FoodRelation;
  days: number | null;
  note: string | null;
  lang: DoseLang;
}): Promise<SetDoseLabelResult> {
  await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_set_dose_label", {
    p_sale_line: input.saleLineId,
    p_patient: input.patient,
    p_qty: input.qty,
    p_unit: input.unit,
    p_times: input.timesPerDay,
    p_food: input.food,
    p_days: input.days ?? undefined,
    p_note: input.note ?? undefined,
    p_lang: input.lang,
  });
  if (!error) return { ok: true };
  const msg = error.message ?? "";
  if (msg.includes("sale_line_not_found")) return { ok: false, code: "notFound" };
  const field = /bad_label:(\w+)/.exec(msg)?.[1];
  if (field && ["patient", "qty", "unit", "times", "food", "days", "note", "lang"].includes(field)) return { ok: false, code: field as DoseField };
  return { ok: false, code: "generic" };
}

/** Owners and managers: every preset of the business, shown and hidden, for the presets screen. */
export async function listAllDosePresets(): Promise<DosePreset[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_dose_presets")
    .select("id, dose_qty, dose_unit, times_per_day, food_relation, duration_days, sort, active")
    .order("sort")
    .order("created_at");
  if (error) throw new Error("dose_presets_failed");
  return data.map((r) => ({
    id: r.id,
    qty: Number(r.dose_qty),
    unit: asUnit(r.dose_unit),
    timesPerDay: r.times_per_day,
    food: asFood(r.food_relation),
    days: r.duration_days,
    sort: r.sort,
    active: r.active,
  }));
}

export type PresetResult = { ok: true } | { ok: false; code: "notAllowed" | "notFound" | "generic" };

function presetError(message: string | undefined): PresetResult {
  const msg = message ?? "";
  if (msg.includes("not_allowed")) return { ok: false, code: "notAllowed" };
  if (msg.includes("preset_not_found")) return { ok: false, code: "notFound" };
  return { ok: false, code: "generic" };
}

/** Adds a preset (no id) or changes one; the database allows owners and managers only. */
export async function saveDosePreset(input: DoseRegimen & { id: string | null; sort: number }): Promise<PresetResult> {
  await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_save_dose_preset", {
    p_name: presetName(input),
    p_qty: input.qty,
    p_unit: input.unit,
    p_times: input.timesPerDay,
    p_food: input.food,
    p_days: input.days ?? undefined,
    p_sort: input.sort,
    ...(input.id ? { p_id: input.id } : {}),
  });
  return error ? presetError(error.message) : { ok: true };
}

/** Hides a preset from the label form, or shows it again. */
export async function setDosePresetActive(id: string, active: boolean): Promise<PresetResult> {
  await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_toggle_dose_preset", { p_id: id, p_active: active });
  return error ? presetError(error.message) : { ok: true };
}
