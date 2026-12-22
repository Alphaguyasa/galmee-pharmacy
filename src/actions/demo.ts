"use server";

import { revalidatePath } from "next/cache";
import { isPracticeBook } from "@/lib/galmee/book-kind";
import { resetDemo } from "@/server/dal/demo";
import { getSession } from "@/server/dal/session";

export type ResetState = { ok: boolean } | undefined;

/** The practice book only, owner only; the database checks both again before it touches a row. */
export async function resetDemoAction(): Promise<ResetState> {
  const { profile, tenant } = await getSession();
  if (profile.role !== "owner" || !isPracticeBook(tenant.name)) return { ok: false };
  const ok = await resetDemo();
  if (ok) revalidatePath("/", "layout");
  return { ok };
}
