/**
 * The voice counter's spend cap (W5 step 24): every recording asks the business's daily voice budget first
 * (`llm_try('m4', seconds)`, core_ins_08: 900 seconds a business a day) and records what it really cost after
 * (`llm_settle`). Fails closed: if the cap function is missing, errors or says no, nothing is sent to a paid
 * service and the person types instead. Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import type { VoiceInput, VoicePath, VoiceResult } from "./voice-reader";

/** The two calls used, on a Supabase client signed in as the person (the business is theirs, never an argument). */
export type CapClient = {
  rpc(fn: "llm_try", args: { p_path: string; p_units: number }): PromiseLike<{ data: unknown; error: unknown }>;
  rpc(fn: "llm_settle", args: { p_usage_id: number; p_units: number; p_birr: number }): PromiseLike<{ data: unknown; error: unknown }>;
};

export const MAX_VOICE_SECONDS = 30;
/** Bytes per second of the recorder's 16 kbit/s Opus, to bound a client-claimed duration from the file size. */
export const OPUS_BYTES_PER_SECOND = 2000;
// Birr-equivalent cost per second, for the spend record only (155 birr per USD, list prices December 2026):
// Gemini 2.5 Flash audio input ≈ 32 tokens/s at $1 per million tokens; Speech-to-Text $0.016 per minute.
const BIRR_PER_SECOND = { gemini: (32 * 1) / 1e6 * 155, stt: (0.016 / 60) * 155, none: 0 } as const;

/** Seconds to charge: what the recorder says, never less than the file size implies, 1..30. */
export function chargedSeconds(claimed: unknown, bytes: number): number {
  const c = typeof claimed === "number" && Number.isFinite(claimed) ? claimed : 0;
  return Math.min(MAX_VOICE_SECONDS, Math.max(1, Math.ceil(c), Math.ceil(bytes / OPUS_BYTES_PER_SECOND)));
}

export type CappedResult = VoiceResult | { draft: null; transcript: null; via: "none"; error: "over_cap" | "cap_unavailable" };

export async function readWithCap(client: CapClient, path: VoicePath, input: VoiceInput, seconds: number): Promise<CappedResult> {
  let usageId: number | undefined;
  try {
    const { data, error } = await client.rpc("llm_try", { p_path: "m4", p_units: seconds });
    const r = (data ?? {}) as { allowed?: boolean; usage_id?: number; reason?: string };
    if (error || typeof r !== "object") return { draft: null, transcript: null, via: "none", error: "cap_unavailable" };
    if (r.allowed !== true) return { draft: null, transcript: null, via: "none", error: "over_cap" };
    usageId = typeof r.usage_id === "number" ? r.usage_id : undefined;
  } catch {
    return { draft: null, transcript: null, via: "none", error: "cap_unavailable" };
  }
  const result = await path(input);
  if (usageId !== undefined) {
    const birr = Math.round(seconds * BIRR_PER_SECOND[result.via] * 10000) / 10000;
    await Promise.resolve(client.rpc("llm_settle", { p_usage_id: usageId, p_units: seconds, p_birr: birr })).catch(() => {});
  }
  return result;
}
