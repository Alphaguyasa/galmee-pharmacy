import "server-only";
import { createClient } from "@/lib/supabase/server";
import { voiceFromEnv } from "@/lib/galmee/voice-reader";
import { chargedSeconds, readWithCap, type CapClient, type CappedResult } from "@/lib/galmee/voice-cap";
import type { VoiceTarget } from "@/lib/galmee/voice-intent";
import { getSession } from "./session";

/**
 * Whether the till shows the mic: switched on for this deployment (VOICE_COUNTER=on) and a speech key is set.
 * The business's daily voice budget is checked on every recording, so this alone never spends anything.
 */
export function voiceCounterAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.VOICE_COUNTER?.trim().toLowerCase() === "on" && voiceFromEnv(env) !== null;
}

/** One recording → a checked draft for the given screen, or a reason. Signed-in members only. */
export async function readVoiceDraft(audio: Uint8Array, mimeType: string, claimedSeconds: unknown, target: VoiceTarget, lang: "am" | "om" | "en"): Promise<CappedResult> {
  await getSession(); // redirects anyone not signed in to a business
  const path = voiceCounterAvailable() ? voiceFromEnv() : null;
  if (!path) return { draft: null, transcript: null, via: "none", error: "cap_unavailable" };
  const supabase = await createClient();
  // llm_try / llm_settle (core_ins_08) are newer than the generated types; CapClient names exactly what is used.
  const seconds = chargedSeconds(claimedSeconds, audio.length);
  return readWithCap(supabase as unknown as CapClient, path, { audio, mimeType, target, lang, signal: AbortSignal.timeout(12_000) }, seconds);
}
