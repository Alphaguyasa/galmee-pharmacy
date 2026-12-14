import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { SigningKeyRow } from "@/lib/galmee/signing-keys";
import { getSession } from "./session";

// tenant_signing_keys and the signing_* RPCs (core_sign_01) are not in the generated types yet.
async function db(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient;
}

export type SigningKeyResult = { ok: true } | { ok: false; code: "forbidden" | "generic" };

/** This business's keys (RLS: members read their own business's public key rows). Empty when the table is missing. */
export async function listSigningKeys(): Promise<SigningKeyRow[]> {
  await getSession();
  const supabase = await db();
  const { data, error } = await supabase
    .from("tenant_signing_keys")
    .select("key_id, status, created_at, retired_at, revoked_at, revoked_reason, rotate_requested_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return [];
  return (data ?? []) as SigningKeyRow[];
}

const fail = (message: string | undefined): SigningKeyResult =>
  ({ ok: false, code: /not_allowed|forbidden|42501/.test(message ?? "") ? "forbidden" : "generic" });

/** Owner: ask the key job to replace the active key. */
export async function requestKeyRotation(): Promise<SigningKeyResult> {
  const supabase = await db();
  const { error } = await supabase.rpc("signing_request_rotation");
  return error ? fail(error.message) : { ok: true };
}

/** Owner: revoke one key of this business (receipts it signed then verify as revoked). */
export async function revokeSigningKey(keyId: string, reason: string): Promise<SigningKeyResult> {
  const supabase = await db();
  const { error } = await supabase.rpc("signing_revoke_key", { p_key_id: keyId, p_reason: reason || null });
  return error ? fail(error.message) : { ok: true };
}
