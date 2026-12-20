/**
 * The voice counter's drafts: what a spoken sentence may turn into. Three kinds, each only ever a DRAFT that the
 * person confirms with one tap on the normal form (nothing here records anything):
 *   weighing  — "ለቦንሳ ገመዳ ሁለት መቶ ኪሎ በሰባ ብር"   → farmer, kilos, price per kilo (coffee buy screen)
 *   repayment — "አበበ ከበደ አምስት መቶ ብር በቴሌብር ከፈለ" → customer, amount, method      (credit customers)
 *   sale      — "ሁለት ፓራሲታሞል በሃምሳ ብር በዱቤ"      → one item, quantity, price, payment (till)
 *
 * Two ways in, one check out:
 *   - the speech model answers JSON in VOICE_SCHEMA (single call, audio → draft), checked by `parseDraft`;
 *   - the fallback speech-to-text gives a transcript, read by `draftFromTranscript` (no model, no guessing).
 * Both end in the same `VoiceDraft`, validated the same way. Anything unclear → null → the form opens empty.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import { numbersIn, tokenize } from "./am-numbers";

export type VoiceKind = "weighing" | "repayment" | "sale";
export type PayMethod = "cash" | "telebirr" | "credit";

export type VoiceDraft =
  | { kind: "weighing"; farmer: string; kg: number; pricePerKg: number | null; nameAlt?: string }
  | { kind: "repayment"; customer: string; amount: number; method: Exclude<PayMethod, "credit">; nameAlt?: string }
  | { kind: "sale"; item: string; qty: number; price: number | null; method: PayMethod };

export const LIMITS = { maxName: 60, maxKg: 100_000, maxPrice: 100_000, maxAmount: 10_000_000, maxQty: 10_000 } as const;

/** Which drafts a screen accepts (the coffee buy screen only weighings, the till only sales…). */
export type VoiceTarget = readonly VoiceKind[];

/** JSON schema for the speech model's answer (also given to it as the response schema). */
export const VOICE_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["weighing", "repayment", "sale", "unclear"] },
    name: { type: ["string", "null"], description: "farmer, customer or item name exactly as spoken; null if none" },
    quantity: { type: ["number", "null"], description: "kilos for a weighing, item count for a sale; null if none" },
    amount: { type: ["number", "null"], description: "birr paid (repayment) or price (per kilo, or per item); null if none" },
    method: { type: ["string", "null"], enum: ["cash", "telebirr", "credit", null] },
    transcript: { type: "string", description: "what was said, word for word, in the language spoken" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
  required: ["kind", "name", "quantity", "amount", "method", "transcript", "confidence"],
  additionalProperties: false,
} as const;

export const MIN_VOICE_CONFIDENCE = 0.6;

/** A name as spoken: trimmed, 1..60 characters, no digits-only, no markup or control characters. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\s+/g, " ").trim();
  if (s.length < 1 || s.length > LIMITS.maxName || /[\u0000-\u001f\u007f<>{}]/.test(s) || /^[\d\s.,]+$/.test(s)) return null;
  return s;
}

const inRange = (n: unknown, lo: number, hi: number): n is number => typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Builds a draft from loose fields, or null when anything is missing or out of bounds. */
export function makeDraft(f: {
  kind: unknown; name: unknown; quantity: unknown; amount: unknown; method: unknown;
}, target: VoiceTarget = ["weighing", "repayment", "sale"]): VoiceDraft | null {
  if (typeof f.kind !== "string" || !(target as readonly string[]).includes(f.kind)) return null;
  const name = cleanName(f.name);
  if (!name) return null;
  const method = f.method === "telebirr" || f.method === "credit" || f.method === "cash" ? f.method : null;
  switch (f.kind) {
    case "weighing": {
      if (!inRange(f.quantity, 0.1, LIMITS.maxKg)) return null;
      const price = f.amount == null ? null : inRange(f.amount, 1, LIMITS.maxPrice) ? round2(f.amount) : undefined;
      if (price === undefined) return null;
      return { kind: "weighing", farmer: name, kg: round2(f.quantity), pricePerKg: price };
    }
    case "repayment": {
      if (!inRange(f.amount, 1, LIMITS.maxAmount) || method === "credit") return null;
      return { kind: "repayment", customer: name, amount: round2(f.amount), method: method ?? "cash" };
    }
    case "sale": {
      const qty = f.quantity == null ? 1 : f.quantity;
      if (!inRange(qty, 1, LIMITS.maxQty) || !Number.isInteger(qty)) return null;
      const price = f.amount == null ? null : inRange(f.amount, 0.01, LIMITS.maxPrice) ? round2(f.amount) : undefined;
      if (price === undefined) return null;
      return { kind: "sale", item: name, qty, price, method: method ?? "cash" };
    }
  }
  return null;
}

/** The speech model's JSON answer → a checked draft (or null: unclear, unsure, malformed, not for this screen). */
export function parseDraft(text: string, target?: VoiceTarget): { draft: VoiceDraft | null; transcript: string | null } {
  let j: Record<string, unknown>;
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) return { draft: null, transcript: null };
    j = v as Record<string, unknown>;
  } catch {
    return { draft: null, transcript: null };
  }
  const transcript = typeof j.transcript === "string" ? j.transcript.slice(0, 500) : null;
  if (!(Number(j.confidence) >= MIN_VOICE_CONFIDENCE)) return { draft: null, transcript };
  return { draft: makeDraft(j as Parameters<typeof makeDraft>[0], target), transcript };
}

// ---- The text path (speech-to-text fallback): keywords + spoken numbers, no model ----

const KG = /^(ኪሎ|ኪ\.ግ|ኪግ|kg|kilo|kilos)$/i;
const BIRR = /^(ብር|birr|br)$/i;
const PAID = /(ከፈለ|ከፈለች|ከፍሏል|ከፍላለች|ከፈሉ|paid|repaid|kaffale|kaffalte)/i;
const TELEBIRR = /(ቴሌብር|ቴሌ\s?ብር|telebirr)/i;
const CREDIT = /^(በዱቤ|ዱቤ|on credit|credit|liqii)$/i;
const NAME_PREFIXES = ["ለአቶ", "ለወ/ሮ", "ለ", "አቶ", "ወ/ሮ"];
const TITLES = new Set(["አቶ", "ወ/ሮ", "ወይዘሮ", "ወ/ሪት", "ዶ/ር"]);

function stripNamePrefix(w: string, forWord: boolean): string {
  for (const p of NAME_PREFIXES) {
    if (p === "ለ" && !forWord) continue;
    if (w.startsWith(p) && w.length > p.length) return w.slice(p.length);
  }
  return w;
}

/**
 * Words before the first number: the farmer or customer name, with a courtesy title (አቶ, ወ/ሮ) taken off, and for a
 * weighing also a leading "ለ" ("for <farmer>"). "ለ" is also how some names start (ለማ, ለገሰ), so when something was
 * taken off, the name as spoken comes back too (`alt`) and the screen matches either one against its own list.
 * A repayment's payer is the subject ("ለማ … ከፈለ"), so a bare "ለ" is never taken off there.
 */
function nameBefore(tokens: string[], end: number, forWord: boolean): { name: string | null; alt?: string } {
  const words = tokens.slice(0, end).filter((w) => !BIRR.test(w));
  if (words.length === 0) return { name: null };
  // A title said as its own word ("ለአቶ ደሳለኝ", "ወ/ሮ አልማዝ") is dropped whole.
  const bare = forWord && words[0].startsWith("ለ") ? words[0].slice(1) : words[0];
  const rest = TITLES.has(bare) || TITLES.has(words[0]) ? words.slice(1) : null;
  const named = rest ?? [stripNamePrefix(words[0], forWord), ...words.slice(1)];
  const first = rest ? "" : named[0];
  const name = cleanName(named.join(" "));
  const spoken = cleanName(words.join(" "));
  return (rest || first !== words[0]) && spoken && name ? { name, alt: spoken } : { name };
}

function withAlt<T extends VoiceDraft | null>(d: T, alt?: string): T {
  return d && alt && d.kind !== "sale" ? ({ ...d, nameAlt: alt } as T) : d;
}

/** A transcript → a draft for one of the target kinds, or null when it does not read clearly as one. */
export function draftFromTranscript(text: string, target: VoiceTarget = ["weighing", "repayment", "sale"]): VoiceDraft | null {
  const tokens = tokenize(text.slice(0, 500));
  if (tokens.length < 2) return null;
  const nums = numbersIn(tokens.join(" "));
  if (nums.length === 0) return null;
  const after = (n: { end: number }) => tokens[n.end] ?? "";
  const isTelebirr = TELEBIRR.test(text);
  const isCredit = tokens.some((w) => CREDIT.test(w)) || /on credit/i.test(text);

  // Weighing: "<name> <number> ኪሎ [<number> ብር]".
  const kgAt = nums.findIndex((n) => KG.test(after(n)));
  if (kgAt >= 0 && target.includes("weighing")) {
    const price = nums.slice(kgAt + 1).find((n) => BIRR.test(after(n)));
    const who = nameBefore(tokens, nums[kgAt].start, true);
    return withAlt(makeDraft({ kind: "weighing", name: who.name, quantity: nums[kgAt].value, amount: price?.value ?? null, method: null }, target), who.alt);
  }
  if (kgAt >= 0) return null;

  // Repayment: "<name> <number> ብር [በቴሌብር] ከፈለ".
  if (PAID.test(text) && target.includes("repayment")) {
    const amt = nums.find((n) => BIRR.test(after(n))) ?? (nums.length === 1 ? nums[0] : undefined);
    if (!amt || isCredit) return null;
    const who = nameBefore(tokens, nums[0].start, false);
    return withAlt(makeDraft({ kind: "repayment", name: who.name, quantity: null, amount: amt.value, method: isTelebirr ? "telebirr" : "cash" }, target), who.alt);
  }

  // Sale: "<qty> <item words> [<number> ብር] [በዱቤ|በቴሌብር]" — the quantity comes first, the item follows it.
  if (target.includes("sale") && nums[0].start === 0) {
    const qty = nums[0];
    const price = nums.slice(1).find((n) => BIRR.test(after(n)));
    const itemEnd = price ? price.start : tokens.findIndex((w, i) => i >= qty.end && (CREDIT.test(w) || TELEBIRR.test(w)));
    const itemWords = tokens.slice(qty.end, itemEnd < 0 ? tokens.length : itemEnd).filter((w) => !BIRR.test(w) && !CREDIT.test(w) && !TELEBIRR.test(w));
    return makeDraft({
      kind: "sale", name: itemWords.join(" "), quantity: qty.value, amount: price?.value ?? null,
      method: isCredit ? "credit" : isTelebirr ? "telebirr" : "cash",
    }, target);
  }
  return null;
}
