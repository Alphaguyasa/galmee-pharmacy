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

export type ReadStrings = {
  reading: string;
  readingHint: string;
  tryAgain: string;
  photoFailed: string;
  reviewTitle: string;
  reviewIntro: string;
  confirming: string;
  anotherPage: string;
  waitingTitle: string;
  waitingUploaded: string;
  waitingExtracted: (lines: number) => string;
  readNow: string;
  checkLines: string;
  remove: string;
  removeFailed: string;
  failures: Record<ReadFailure | "reading_off", string>;
};

const READ_STRINGS: Record<"en" | "am" | "om", ReadStrings> = {
  en: {
    reading: "Reading the page…",
    readingHint: "This takes up to a minute. Keep this screen open.",
    tryAgain: "Read again",
    photoFailed: "The photo could not be shown. Read the page again.",
    reviewTitle: "Check every line",
    reviewIntro: "Compare each line with the photo. Fix what is wrong, leave out what does not belong, and tick the rest.",
    confirming: "Saving balances…",
    anotherPage: "Photograph the next page",
    waitingTitle: "Pages waiting",
    waitingUploaded: "Not read yet",
    waitingExtracted: (n) => `Read: ${n} ${n === 1 ? "line" : "lines"} to check`,
    readNow: "Read",
    checkLines: "Check lines",
    remove: "Remove",
    removeFailed: "The page could not be removed. Try again.",
    failures: {
      reading_off: "Reading notebook photos is not switched on for this pharmacy yet. Your page is saved and can be read later.",
      not_allowed: "Only the owner or a manager can read notebook pages.",
      not_found: "This page was not found.",
      closed: "This page is already confirmed or was removed.",
      too_many_reads: "This page was read 3 times already. Take a clearer photo of it.",
      daily_cap: "Your pharmacy has read 60 pages today. Continue tomorrow.",
      photo_missing: "The photo of this page is missing. Take it again.",
      reader_failed: "The page could not be read just now. Try again.",
      unreadable: "No lines could be read on this photo. Take it again, flat and in good light.",
      save_failed: "The lines could not be saved. Try again.",
    },
  },
  am: {
    reading: "ገጹ እየተነበበ ነው…",
    readingHint: "እስከ አንድ ደቂቃ ሊወስድ ይችላል። ይህን ገጽ ክፍት ያድርጉት።",
    tryAgain: "እንደገና አንብብ",
    photoFailed: "ፎቶው ሊታይ አልቻለም። ገጹን እንደገና ያስነብቡ።",
    reviewTitle: "እያንዳንዱን መስመር ያረጋግጡ",
    reviewIntro: "እያንዳንዱን መስመር ከፎቶው ጋር ያወዳድሩ። የተሳሳተውን ያስተካክሉ፣ የማይገባውን ያውጡ፣ የቀረውን ምልክት ያድርጉ።",
    confirming: "ዕዳዎቹ እየተመዘገቡ ነው…",
    anotherPage: "ቀጣዩን ገጽ ፎቶ አንሳ",
    waitingTitle: "የሚጠብቁ ገጾች",
    waitingUploaded: "ገና አልተነበበም",
    waitingExtracted: (n) => `ተነቧል፤ የሚረጋገጡ ${n} መስመሮች`,
    readNow: "አንብብ",
    checkLines: "መስመሮቹን አረጋግጥ",
    remove: "አስወግድ",
    removeFailed: "ገጹ ሊወገድ አልቻለም። እንደገና ይሞክሩ።",
    failures: {
      reading_off: "የደብተር ፎቶ ማንበብ ለዚህ ፋርማሲ ገና አልበራም። ገጹ ተቀምጧል፤ በኋላ ሊነበብ ይችላል።",
      not_allowed: "የደብተር ገጽ ማስነበብ የሚችሉት ባለቤቱ ወይም ሥራ አስኪያጅ ብቻ ናቸው።",
      not_found: "ይህ ገጽ አልተገኘም።",
      closed: "ይህ ገጽ ቀድሞ ተረጋግጧል ወይም ተሰርዟል።",
      too_many_reads: "ይህ ገጽ 3 ጊዜ ተነቧል። የበለጠ ግልጽ ፎቶ ያንሱ።",
      daily_cap: "ፋርማሲዎ ዛሬ 60 ገጾች አስነብቧል። ነገ ይቀጥሉ።",
      photo_missing: "የዚህ ገጽ ፎቶ አልተገኘም። እንደገና ያንሱ።",
      reader_failed: "ገጹ አሁን ሊነበብ አልቻለም። እንደገና ይሞክሩ።",
      unreadable: "በዚህ ፎቶ ላይ ምንም መስመር ሊነበብ አልቻለም። ጠፍጣፋ አድርገው በጥሩ ብርሃን እንደገና ያንሱ።",
      save_failed: "መስመሮቹ ሊቀመጡ አልቻሉም። እንደገና ይሞክሩ።",
    },
  },
  om: {
    reading: "Fuulli dubbifamaa jira…",
    readingHint: "Hanga daqiiqaa tokkoo fudhachuu danda'a. Fuula kana banaa godhaa.",
    tryAgain: "Irra deebi'i dubbisi",
    photoFailed: "Suuraan argisiifamuu hin dandeenye. Fuula irra deebi'aa dubbisaa.",
    reviewTitle: "Sarara hunda mirkaneessaa",
    reviewIntro: "Sarara tokkoon tokkoon suuraa wajjin wal bira qabaa. Kan dogoggore sirreessaa, kan hin barbaachifne baasaa, kan hafe mallattoo godhaa.",
    confirming: "Liqiin galmaa'aa jira…",
    anotherPage: "Fuula itti aanu suuraa kaasi",
    waitingTitle: "Fuulota eegaa jiran",
    waitingUploaded: "Ammallee hin dubbifamne",
    waitingExtracted: (n) => `Dubbifameera: sarara ${n} mirkanaa'uu qaba`,
    readNow: "Dubbisi",
    checkLines: "Sararoota mirkaneessi",
    remove: "Haqi",
    removeFailed: "Fuulli haqamuu hin dandeenye. Irra deebi'aa yaalaa.",
    failures: {
      reading_off: "Suuraa galmee dubbisuun faarmaasii kanaaf ammallee hin banamne. Fuulli olkaa'ameera, booda dubbifamuu danda'a.",
      not_allowed: "Fuula galmee kan dubbisiisuu danda'an abbaa qabeenyaa ykn hoggantoota qofa.",
      not_found: "Fuulli kun hin argamne.",
      closed: "Fuulli kun duraan mirkanaa'eera ykn haqameera.",
      too_many_reads: "Fuulli kun yeroo 3 dubbifameera. Suuraa caalaa ifa ta'e kaasaa.",
      daily_cap: "Faarmaasiin keessan har'a fuula 60 dubbisiiseera. Boru itti fufaa.",
      photo_missing: "Suuraan fuula kanaa hin argamne. Irra deebi'aa kaasaa.",
      reader_failed: "Fuulli amma dubbifamuu hin dandeenye. Irra deebi'aa yaalaa.",
      unreadable: "Suuraa kana irratti sararri tokkollee hin dubbifamne. Diriirsaa ifa gaarii keessatti irra deebi'aa kaasaa.",
      save_failed: "Sararoonni olkaa'amuu hin dandeenye. Irra deebi'aa yaalaa.",
    },
  },
};

export function readStrings(lang: string): ReadStrings {
  return READ_STRINGS[lang === "am" || lang === "om" ? lang : "en"];
}

/** Whether pressing "read again" can help (as opposed to taking a new photo or waiting a day). */
export function canRetryRead(reason: ReadFailure | "reading_off"): boolean {
  return reason === "reader_failed" || reason === "save_failed";
}

/** A photographed page not confirmed or removed yet, as listed for the owner. */
export type WaitingPage = { id: string; photoPath: string; createdAt: string; rows: ExtractedRow[] | null };

const FLAGS = new Set(["low_confidence", "amount_unreadable", "name_missing", "phone_unreadable", "duplicate_name"]);

/**
 * Rows stored on a draft by `import_draft_save_reading` (they went through `parseExtraction` first), checked
 * again on the way out: anything not in the expected shape makes the whole page "read again" instead.
 */
export function storedRows(value: unknown): ExtractedRow[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 120) return null;
  const rows: ExtractedRow[] = [];
  for (const v of value) {
    if (!v || typeof v !== "object") return null;
    const o = v as Record<string, unknown>;
    const okNum = (x: unknown) => typeof x === "number" && Number.isFinite(x);
    const okStr = (x: unknown) => x === null || typeof x === "string";
    if (!Number.isInteger(o.line) || (o.line as number) < 1 || typeof o.name !== "string") return null;
    if (!(o.value === null || (okNum(o.value) && Number.isInteger(o.value) && (o.value as number) >= 0))) return null;
    if (!okStr(o.phone) || !okStr(o.dateText) || !okNum(o.confidence)) return null;
    if (!Array.isArray(o.flags) || !o.flags.every((f) => typeof f === "string" && FLAGS.has(f))) return null;
    rows.push({
      line: o.line as number,
      name: o.name,
      value: o.value as number | null,
      phone: o.phone as string | null,
      dateText: o.dateText as string | null,
      confidence: o.confidence as number,
      flags: o.flags as ExtractedRow["flags"],
    });
  }
  return rows;
}
