"use server";

import { isHabitKind, isMissingHabitFunction } from "@/lib/galmee/habit";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/server/dal/session";

export type HabitMarkResult = "ok" | "unavailable" | "failed";

/**
 * Records one usage signal for the signed-in member (today, Addis Ababa). Never throws and never shows anything:
 * "unavailable" means this database does not take these signals yet, so the caller waits until tomorrow.
 */
export async function markHabit(kind: unknown): Promise<HabitMarkResult> {
  if (!isHabitKind(kind)) return "failed";
  if (!(await getUserId())) return "failed";
  const supabase = await createClient();
  const { error } = await supabase.rpc("habit_mark", { p_kind: kind });
  if (!error) return "ok";
  return isMissingHabitFunction(error.message) ? "unavailable" : "failed";
}
