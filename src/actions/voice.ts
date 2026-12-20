"use server";

import { readVoiceDraft } from "@/server/dal/voice";
import type { VoiceDraft } from "@/lib/galmee/voice-intent";
import { MAX_AUDIO_BYTES } from "@/lib/galmee/voice-reader";

export type VoiceSaleDTO =
  | { ok: true; draft: Extract<VoiceDraft, { kind: "sale" }> }
  | { ok: false; reason: "unclear" | "over_cap" | "off" | "failed" };

/** A spoken sale at the till ("ሁለት ፓራሲታሞል በዱቤ") → a draft that only fills the search and payment; never a sale. */
export async function readSpokenSale(form: FormData): Promise<VoiceSaleDTO> {
  const file = form.get("audio");
  const lang = form.get("lang");
  if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_AUDIO_BYTES) return { ok: false, reason: "failed" };
  const r = await readVoiceDraft(
    new Uint8Array(await file.arrayBuffer()),
    file.type || "audio/webm",
    Number(form.get("seconds")),
    ["sale"],
    lang === "om" || lang === "en" ? lang : "am",
  );
  if (r.draft?.kind === "sale") return { ok: true, draft: r.draft };
  if (r.error === "over_cap") return { ok: false, reason: "over_cap" };
  if (r.error === "cap_unavailable") return { ok: false, reason: "off" };
  return { ok: false, reason: r.error === "unclear" ? "unclear" : "failed" };
}
