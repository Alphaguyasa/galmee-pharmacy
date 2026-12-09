"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CloseDayResult } from "@/lib/galmee/day-close";
import { closeBusinessDay } from "@/server/dal/day-close";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function closeDay(day: unknown): Promise<CloseDayResult> {
  const parsed = Day.safeParse(day);
  if (!parsed.success) return { ok: false, code: "generic" };
  const result = await closeBusinessDay(parsed.data);
  if (result.ok) revalidatePath("/");
  return result;
}
