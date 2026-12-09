"use server";

import { revalidatePath } from "next/cache";
import { checkDoseLabel } from "@/lib/galmee/dose-label";
import {
  saveDosePreset,
  setDoseLabel,
  setDosePresetActive,
  type PresetResult,
  type SetDoseLabelResult,
} from "@/server/dal/dose-labels";
import { getSession } from "@/server/dal/session";
import { doseLabelSchema, dosePresetSchema } from "@/server/validation";
import { z } from "zod";

/** Saves (or rewrites) the dose label of one sold line. Any member may label; the database checks the business. */
export async function saveDoseLabel(input: unknown): Promise<SetDoseLabelResult> {
  const parsed = doseLabelSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const map: Record<string, SetDoseLabelResult & { ok: false }> = {
      patient: { ok: false, code: "patient" },
      qty: { ok: false, code: "qty" },
      unit: { ok: false, code: "unit" },
      timesPerDay: { ok: false, code: "times" },
      food: { ok: false, code: "food" },
      days: { ok: false, code: "days" },
      note: { ok: false, code: "note" },
      lang: { ok: false, code: "lang" },
    };
    return (typeof field === "string" && map[field]) || { ok: false, code: "generic" };
  }
  await getSession();
  const d = parsed.data;
  const bad = checkDoseLabel({ ...d, timesPerDay: d.timesPerDay });
  if (bad) return { ok: false, code: bad };
  const result = await setDoseLabel(d);
  if (result.ok) revalidatePath(`/sales/${d.saleId}`);
  return result;
}

/** Owners and managers: add or change one common regimen. */
export async function saveDosePresetAction(input: unknown): Promise<PresetResult> {
  const parsed = dosePresetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic" };
  const result = await saveDosePreset(parsed.data);
  if (result.ok) revalidatePath("/stock/dose-presets");
  return result;
}

/** Owners and managers: hide a regimen from the label form, or show it again. */
export async function toggleDosePresetAction(id: unknown, active: unknown): Promise<PresetResult> {
  const parsed = z.object({ id: z.uuid(), active: z.boolean() }).safeParse({ id, active });
  if (!parsed.success) return { ok: false, code: "generic" };
  const result = await setDosePresetActive(parsed.data.id, parsed.data.active);
  if (result.ok) revalidatePath("/stock/dose-presets");
  return result;
}
