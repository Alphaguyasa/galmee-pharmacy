"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cleanReason } from "@/lib/galmee/signing-keys";
import { hasRecentAuth } from "@/server/dal/reauth";
import { getSession } from "@/server/dal/session";
import { requestKeyRotation, revokeSigningKey } from "@/server/dal/signing-keys";

export type KeyActionResult = { ok: true } | { ok: false; code: "forbidden" | "reauth" | "generic" };

/** Owner only, with a recent password (the RPCs check the owner role again). */
async function guard(): Promise<KeyActionResult | null> {
  const { profile } = await getSession();
  if (profile.role !== "owner") return { ok: false, code: "forbidden" };
  if (!(await hasRecentAuth())) return { ok: false, code: "reauth" };
  return null;
}

export async function replaceReceiptKey(): Promise<KeyActionResult> {
  const denied = await guard();
  if (denied) return denied;
  const result = await requestKeyRotation();
  if (result.ok) revalidatePath("/staff/receipt-key");
  return result;
}

export async function revokeReceiptKey(keyId: unknown, reason: unknown): Promise<KeyActionResult> {
  const parsed = z.object({ keyId: z.string().regex(/^[0-9a-f]{16}$/), reason: z.string().max(400) }).safeParse({ keyId, reason });
  if (!parsed.success) return { ok: false, code: "generic" };
  const denied = await guard();
  if (denied) return denied;
  const result = await revokeSigningKey(parsed.data.keyId, cleanReason(parsed.data.reason));
  if (result.ok) revalidatePath("/staff/receipt-key");
  return result;
}
