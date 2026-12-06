import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { MAX_OPEN_DRAFTS, canImport } from "@/lib/galmee/notebook-import";
import { storedRows, type WaitingPage } from "@/lib/galmee/notebook-read";
import { getSession } from "./session";

/**
 * Credit notebook pages of this pharmacy that are photographed but not confirmed or removed yet, newest first.
 * Owners and managers only (the table's own policy says the same).
 */
export async function listWaitingNotebookPages(): Promise<WaitingPage[]> {
  const session = await getSession();
  if (!canImport(session.profile.role)) return [];
  // import_drafts is newer than the generated types.
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { data, error } = await supabase
    .from("import_drafts")
    .select("id, photo_path, status, extracted, created_at")
    .eq("kind", "customer_balances")
    .in("status", ["uploaded", "extracted"])
    .order("created_at", { ascending: false })
    .limit(MAX_OPEN_DRAFTS);
  if (error) throw new Error("notebook_pages_failed");
  return (data as { id: string; photo_path: string; status: string; extracted: unknown; created_at: string }[]).map((d) => ({
    id: d.id,
    photoPath: d.photo_path,
    createdAt: d.created_at,
    rows: d.status === "extracted" ? storedRows(d.extracted) : null,
  }));
}
