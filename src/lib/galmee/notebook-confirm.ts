/**
 * Notebook camera, confirm step: sends the rows the owner checked on the review screen to `import_draft_confirm`,
 * which turns each line into an opening balance (finds the customer by phone, then by exact name, or adds them,
 * and records the amount as debt in the credit ledger). Nothing is posted unless every line is accepted.
 *
 * The call carries a client reference made once per confirm (`newConfirmRef`) and kept across retries, so a retry
 * after a dropped connection returns the first result instead of posting the balances twice.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import type { EthLang } from "./eth-calendar";
import type { ConfirmRow } from "./notebook-review";

/** The small part of the Supabase client this needs. */
export interface ConfirmClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export type ConfirmSummary = { rows: number; created: number; matched: number; totalSantim: number };

export type ConfirmFailure =
  | { reason: "not_allowed" | "not_found" | "closed" | "not_supported" | "invalid" | "failed" }
  | { reason: "ambiguous" | "bad_line"; line: number };

export type ConfirmResult = ({ ok: true } & ConfirmSummary) | ({ ok: false } & ConfirmFailure);

/** One reference per confirm attempt; reuse it when retrying the same confirm. */
export function newConfirmRef(): string {
  return `nb-${crypto.randomUUID()}`;
}

export function confirmFailure(err: { message?: string; code?: string } | null): ConfirmFailure {
  const m = `${err?.message ?? ""}`;
  const line = /(ambiguous_customer|invalid_row):(\d+)/.exec(m);
  if (line) return { reason: line[1] === "ambiguous_customer" ? "ambiguous" : "bad_line", line: Number(line[2]) };
  if (m.includes("draft_closed")) return { reason: "closed" };
  if (m.includes("kind_not_supported") || err?.code === "0A000") return { reason: "not_supported" };
  if (m.includes("invalid_rows") || m.includes("bad_client_ref")) return { reason: "invalid" };
  if (err?.code === "P0002" || m.includes("draft_not_found")) return { reason: "not_found" };
  if (err?.code === "42501" || m.includes("not_allowed") || m.includes("not_a_member")) return { reason: "not_allowed" };
  return { reason: "failed" };
}

function toSummary(data: unknown): ConfirmSummary | null {
  const o = data as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return null;
  const n = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? (o[k] as number) : null);
  const rows = n("rows"), created = n("created"), matched = n("matched"), total = n("total_santim");
  if (rows === null || created === null || matched === null || total === null) return null;
  return { rows, created, matched, totalSantim: total };
}

export async function confirmDraft(opts: {
  client: ConfirmClient;
  draftId: string;
  rows: ConfirmRow[];
  clientRef: string;
}): Promise<ConfirmResult> {
  if (opts.rows.length === 0) return { ok: false, reason: "invalid" };
  let res: Awaited<ReturnType<ConfirmClient["rpc"]>>;
  try {
    res = await opts.client.rpc("import_draft_confirm", {
      p_id: opts.draftId,
      p_rows: opts.rows.map((r) => ({ line: r.line, name: r.name, value: r.value, phone: r.phone })),
      p_client_ref: opts.clientRef,
    });
  } catch {
    return { ok: false, reason: "failed" };
  }
  if (res.error) return { ok: false, ...confirmFailure(res.error) };
  const summary = toSummary(res.data);
  return summary ? { ok: true, ...summary } : { ok: false, reason: "failed" };
}

export type ConfirmStrings = {
  done: (s: ConfirmSummary, birr: string) => string;
  failure: (f: ConfirmFailure) => string;
};

const STRINGS: Record<EthLang, ConfirmStrings> = {
  en: {
    done: (s, birr) =>
      `Added ${birr} birr of opening balances for ${s.rows} ${s.rows === 1 ? "customer" : "customers"} (${s.created} new, ${s.matched} already in your list)`,
    failure: (f) => {
      switch (f.reason) {
        case "ambiguous": return `Line ${f.line}: two or more customers have this name. Add the phone number so the right one is chosen.`;
        case "bad_line": return `Line ${f.line} is not complete: check the name, amount and phone.`;
        case "closed": return "This page is already confirmed or was removed.";
        case "not_supported": return "Stock counts cannot be confirmed here yet.";
        case "not_allowed": return "Only the owner or a manager can confirm balances.";
        case "not_found": return "This page was not found.";
        case "invalid": return "Nothing to confirm: check the lines and try again.";
        default: return "Could not confirm. Nothing was added. Try again.";
      }
    },
  },
  am: {
    done: (s, birr) => `ለ${s.rows} ደንበኞች የ${birr} ብር የመነሻ ዕዳ ተመዝግቧል (${s.created} አዲስ፣ ${s.matched} ቀድሞ የነበሩ)`,
    failure: (f) => {
      switch (f.reason) {
        case "ambiguous": return `መስመር ${f.line}፦ ይህ ስም ያላቸው ከአንድ በላይ ደንበኞች አሉ። ትክክለኛው እንዲመረጥ ስልክ ቁጥሩን ያስገቡ።`;
        case "bad_line": return `መስመር ${f.line} ያልተሟላ ነው፤ ስሙን፣ መጠኑንና ስልኩን ያረጋግጡ።`;
        case "closed": return "ይህ ገጽ ቀድሞ ተረጋግጧል ወይም ተሰርዟል።";
        case "not_supported": return "የዕቃ ቆጠራ እዚህ ገና ማረጋገጥ አይቻልም።";
        case "not_allowed": return "ዕዳ ማረጋገጥ የሚችሉት ባለቤቱ ወይም ሥራ አስኪያጅ ብቻ ናቸው።";
        case "not_found": return "ይህ ገጽ አልተገኘም።";
        case "invalid": return "የሚረጋገጥ ነገር የለም፤ መስመሮቹን አይተው እንደገና ይሞክሩ።";
        default: return "ማረጋገጥ አልተቻለም። ምንም አልተመዘገበም። እንደገና ይሞክሩ።";
      }
    },
  },
  om: {
    done: (s, birr) => `Maamiltoota ${s.rows}f liqii jalqabaa qarshii ${birr} galmeeffameera (${s.created} haaraa, ${s.matched} duraan turan)`,
    failure: (f) => {
      switch (f.reason) {
        case "ambiguous": return `Sarara ${f.line}: maamiltoonni maqaa kana qaban tokkoo ol jiru. Inni sirrii akka filatamuuf lakkoofsa bilbilaa galchaa.`;
        case "bad_line": return `Sararri ${f.line} guutuu miti: maqaa, hamma fi bilbila mirkaneessaa.`;
        case "closed": return "Fuulli kun duraan mirkanaa'eera ykn haqameera.";
        case "not_supported": return "Lakkoofsi meeshaa as amma mirkaneessuu hin danda'amu.";
        case "not_allowed": return "Liqii mirkaneessuu kan danda'an abbaa qabeenyaa ykn hoggantoota qofa.";
        case "not_found": return "Fuulli kun hin argamne.";
        case "invalid": return "Wanti mirkanaa'u hin jiru: sararoota ilaalaatii irra deebi'aa yaalaa.";
        default: return "Mirkaneessuun hin danda'amne. Homtuu hin galmoofne. Irra deebi'aa yaalaa.";
      }
    },
  },
};

export function confirmStrings(lang: string): ConfirmStrings {
  return STRINGS[(lang === "am" || lang === "om" ? lang : "en") as EthLang];
}
