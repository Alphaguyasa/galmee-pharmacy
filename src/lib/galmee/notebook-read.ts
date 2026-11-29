/**
 * Notebook camera, reading step (server side): reads one import draft's photo and stores the checked rows.
 *
 * Order: `import_draft_begin_read` first (the database checks owner/manager, own business, and the per-business
 * cost cap, and counts the attempt before any model is paid for), then the photo is downloaded with the same
 * signed-in session, handed to the reader, the answer goes through `parseExtraction`, and only clean rows are
 * saved with `import_draft_save_reading`. Any failure leaves the draft as it was, ready to try again.
 *
 * The reader (a vision model API) is passed in, so this file has no provider in it and tests use a fake.
 * Run it on the server only: the reader holds an API key.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import { EXTRACT_SCHEMA, parseExtraction, type ExtractedRow } from "./notebook-extract";
import { IMPORT_BUCKET, type ImportKind } from "./notebook-import";

export type PageReader = (input: {
  photo: Blob;
  kind: ImportKind;
  schema: typeof EXTRACT_SCHEMA;
  signal?: AbortSignal;
}) => Promise<string>;

/** The small part of the Supabase client this needs (server client with the user's session). */
export interface ReadClient {
  storage: {
    from(bucket: string): { download(path: string): Promise<{ data: Blob | null; error: { message: string } | null }> };
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export type ReadFailure =
  | "not_allowed"
  | "not_found"
  | "closed"
  | "too_many_reads"
  | "daily_cap"
  | "photo_missing"
  | "reader_failed"
  | "unreadable"
  | "save_failed";

export type ReadResult = { ok: true; rows: ExtractedRow[]; needsReview: number } | { ok: false; reason: ReadFailure };

export const READ_TIMEOUT_MS = 60_000;

export function beginReadFailure(err: { message?: string; code?: string } | null): ReadFailure {
  const m = `${err?.message ?? ""}`;
  if (m.includes("daily_read_cap")) return "daily_cap";
  if (m.includes("too_many_reads")) return "too_many_reads";
  if (m.includes("draft_closed")) return "closed";
  if (err?.code === "P0002" || m.includes("draft_not_found")) return "not_found";
  if (err?.code === "42501" || m.includes("not_allowed") || m.includes("not_a_member")) return "not_allowed";
  return "reader_failed";
}

export async function readDraft(opts: {
  client: ReadClient;
  draftId: string;
  reader: PageReader;
  timeoutMs?: number;
}): Promise<ReadResult> {
  const begin = await opts.client.rpc("import_draft_begin_read", { p_id: opts.draftId });
  if (begin.error) return { ok: false, reason: beginReadFailure(begin.error) };
  const row = (Array.isArray(begin.data) ? begin.data[0] : begin.data) as { kind?: string; photo_path?: string } | undefined;
  if (!row?.photo_path || (row.kind !== "customer_balances" && row.kind !== "stock_count")) {
    return { ok: false, reason: "not_found" };
  }
  const kind: ImportKind = row.kind;

  const dl = await opts.client.storage.from(IMPORT_BUCKET).download(row.photo_path);
  if (dl.error || !dl.data) return { ok: false, reason: "photo_missing" };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? READ_TIMEOUT_MS);
  let text: string;
  try {
    text = await opts.reader({ photo: dl.data, kind, schema: EXTRACT_SCHEMA, signal: ctrl.signal });
  } catch {
    return { ok: false, reason: "reader_failed" };
  } finally {
    clearTimeout(timer);
  }

  const parsed = parseExtraction(text, kind);
  if (!parsed.ok) return { ok: false, reason: "unreadable" };

  const saved = await opts.client.rpc("import_draft_save_reading", { p_id: opts.draftId, p_rows: parsed.rows });
  if (saved.error || saved.data !== true) return { ok: false, reason: "save_failed" };
  return parsed;
}
