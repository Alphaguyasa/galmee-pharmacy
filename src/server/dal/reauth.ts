import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isRecentAuth } from "@/lib/galmee/reauth";

/** True when this session's password was typed within the re-auth window (read from the verified token). */
export async function hasRecentAuth(): Promise<boolean> {
  const supabase = await createClient();
  // read-ok: without a valid login the answer is no.
  const { data } = await supabase.auth.getClaims();
  return isRecentAuth(data?.claims, Math.floor(Date.now() / 1000));
}

/**
 * Checks the signed-in user's password by signing in again with the session's own email; on
 * success the new session (fresh sign-in time) replaces the cookies. Never takes an email from
 * the client, so it cannot be used to try other accounts.
 */
export async function confirmOwnPassword(password: string): Promise<"ok" | "wrong" | "generic"> {
  const supabase = await createClient();
  // read-ok: without a valid login the answer is no.
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email : "";
  if (!email) return "generic";
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return "ok";
  return error.status === 400 || /invalid/i.test(error.message) ? "wrong" : "generic";
}
