"use server";

import { z } from "zod";
import { readNotebookDraft, type NotebookReadDTO } from "@/server/dal/notebook";

/** Read a photographed notebook page (an import draft) into rows for the owner to check. */
export async function readNotebookPage(draftId: unknown): Promise<NotebookReadDTO> {
  const parsed = z.uuid().safeParse(draftId);
  if (!parsed.success) return { ok: false, reason: "not_found" };
  return readNotebookDraft(parsed.data);
}
