import "server-only";
import { createClient } from "@/lib/supabase/server";
import { geminiReaderFromEnv } from "@/lib/galmee/gemini-reader";
import { canImport } from "@/lib/galmee/notebook-import";
import { readDraft, type ReadClient, type ReadFailure } from "@/lib/galmee/notebook-read";
import type { ExtractedRow } from "@/lib/galmee/notebook-extract";
import { getSession } from "./session";

export type NotebookReadDTO =
  | { ok: true; rows: ExtractedRow[]; needsReview: number }
  | { ok: false; reason: ReadFailure | "reading_off" };

/** Whether this deployment can read notebook photos at all (a reading key is configured). */
export function notebookReadingAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/**
 * Reads one notebook page draft with the configured vision model and stores the checked rows.
 * Owners and managers only; the database checks the same again, plus the business's daily reading cap,
 * before anything is sent to the model.
 */
export async function readNotebookDraft(draftId: string): Promise<NotebookReadDTO> {
  const session = await getSession();
  if (!canImport(session.profile.role)) return { ok: false, reason: "not_allowed" };
  const reader = geminiReaderFromEnv();
  if (!reader) return { ok: false, reason: "reading_off" };
  const supabase = await createClient();
  // The import RPCs are newer than the generated types; ReadClient names exactly what is used.
  return readDraft({ client: supabase as unknown as ReadClient, draftId, reader });
}
