"use server";

import { z } from "zod";
import { getUserId } from "@/server/dal/session";
import { confirmOwnPassword, hasRecentAuth } from "@/server/dal/reauth";

/** Type the password again before a sensitive action (see src/lib/galmee/reauth.ts). */
export async function confirmPassword(password: unknown): Promise<"ok" | "wrong" | "generic"> {
  if (!(await getUserId())) return "generic";
  const parsed = z.string().min(1).max(128).safeParse(password);
  if (!parsed.success) return "wrong";
  return confirmOwnPassword(parsed.data);
}

/** Whether the next sensitive action will go through without asking for the password. */
export async function checkRecentAuth(): Promise<boolean> {
  if (!(await getUserId())) return false;
  return hasRecentAuth();
}
