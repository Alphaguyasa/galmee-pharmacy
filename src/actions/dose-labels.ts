"use server";

import { revalidatePath } from "next/cache";
import { checkDoseLabel } from "@/lib/galmee/dose-label";
import { moveSorts } from "@/lib/dose-presets";
import {
  listAllDosePresets,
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

/** Owners and managers: move a regimen up or down on the label form (worked out on the server from the saved list). */
export async function moveDosePresetAction(id: unknown, dir: unknown): Promise<PresetResult> {
  const parsed = z.object({ id: z.uuid(), dir: z.enum(["up", "down"]) }).safeParse({ id, dir });
  if (!parsed.success) return { ok: false, code: "generic" };
  const list = await listAllDosePresets();
  const byId = new Map(list.map((p) => [p.id, p]));
  for (const change of moveSorts(list, parsed.data.id, parsed.data.dir)) {
    const p = byId.get(change.id)!;
    const result = await saveDosePreset({ id: p.id, qty: p.qty, unit: p.unit, timesPerDay: p.timesPerDay, food: p.food, days: p.days, sort: change.sort });
    if (!result.ok) {
      revalidatePath("/stock/dose-presets");
      return result;
    }
  }
  revalidatePath("/stock/dose-presets");
  return { ok: true };
}

