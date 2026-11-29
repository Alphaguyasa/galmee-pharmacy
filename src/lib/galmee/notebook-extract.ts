/**
 * Notebook camera, reading step: the strict shape a photo of a notebook page is read into, and the checks every
 * reading goes through before anyone sees it.
 *
 * Whatever reads the photo (a vision model on the server) must answer with JSON that matches EXTRACT_SCHEMA.
 * Its answer is never trusted as is: `parseExtraction` drops anything outside the schema, cleans amounts (Ethiopic
 * and Arabic-Indic digits, "ብር"/"birr", thousands separators), phones (09.. / 07.. / +251..) and date guesses, and
 * marks rows that need a second look. Nothing here touches balances or stock: the owner checks every row beside
 * the photo, and only a confirmed row is imported.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import type { ImportKind } from "./notebook-import";

/** Most lines a single notebook page realistically holds; more means the reading went wrong. */
export const MAX_ROWS_PER_PAGE = 120;
export const MAX_NAME_LEN = 80;
/** 10,000,000 birr in santim: above this a line is almost certainly misread. */
export const MAX_AMOUNT_CENTS = 1_000_000_000;

/** JSON Schema handed to the reader (strict: no extra fields anywhere). */
export const EXTRACT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rows"],
  properties: {
    rows: {
      type: "array",
      maxItems: MAX_ROWS_PER_PAGE,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "amount", "phone", "date", "confidence"],
        properties: {
          name: { type: "string", description: "Customer or item name exactly as written (Ge'ez or Latin script)" },
          amount: { type: "string", description: "Amount owed (customer credit) or quantity counted (stock), as written" },
          phone: { type: ["string", "null"], description: "Phone number if written on the line, else null" },
          date: { type: ["string", "null"], description: "Date on the line as written, else null" },
          confidence: { type: "number", minimum: 0, maximum: 1, description: "How sure the reading of this line is" },
        },
      },
    },
  },
} as const;

export type RowFlag = "low_confidence" | "amount_unreadable" | "name_missing" | "phone_unreadable" | "duplicate_name";

export type ExtractedRow = {
  /** Line number on the page, from 1. */
  line: number;
  name: string;
  /** customer_balances: santim owed; stock_count: whole units counted. null when unreadable. */
  value: number | null;
  /** 2519XXXXXXXX / 2517XXXXXXXX, or null. */
  phone: string | null;
  /** Date as written (shown to the owner, never used for money). */
  dateText: string | null;
  confidence: number;
  flags: RowFlag[];
};

export type ExtractionResult =
  | { ok: true; rows: ExtractedRow[]; needsReview: number }
  | { ok: false; reason: "not_json" | "wrong_shape" | "too_many_rows" | "empty_page" };

const ETHIOPIC_DIGITS: Record<string, string> = { "፩": "1", "፪": "2", "፫": "3", "፬": "4", "፭": "5", "፮": "6", "፯": "7", "፰": "8", "፱": "9" };

/** Arabic-Indic / Persian digits to ASCII. Ethiopic numerals are additive (no zero), so only single ones map. */
function asciiDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[፩-፱]/g, (d) => ETHIOPIC_DIGITS[d] ?? d);
}

/**
 * "1,250.50 ብር" -> 125050 santim; "1.250" (thousands dot) -> 125000; "12 50" -> null (ambiguous).
 * For stock counts only whole numbers count.
 */
export function parseAmount(raw: string, kind: ImportKind): number | null {
  let s = asciiDigits(raw).toLowerCase().replace(/ብር|birr|br\.?|etb/g, "").replace(/\s+/g, " ").trim();
  if (!s || /\d\s+\d/.test(s)) return null;
  s = s.replace(/\s/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  let whole: string;
  let frac = "";
  const lastSep = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  if (lastSep >= 0 && /^\d{1,2}$/.test(s.slice(lastSep + 1))) {
    whole = s.slice(0, lastSep);
    frac = s.slice(lastSep + 1);
  } else {
    whole = s;
  }
  if (whole && !/^\d{1,3}([.,]\d{3})*$|^\d+$/.test(whole)) return null;
  const units = Number(whole.replace(/[.,]/g, "") || "0");
  if (kind === "stock_count") {
    if (frac && Number(frac) !== 0) return null;
    return Number.isSafeInteger(units) && units <= 1_000_000 ? units : null;
  }
  const cents = units * 100 + (frac ? Number(frac.padEnd(2, "0")) : 0);
  return Number.isSafeInteger(cents) && cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

/** Ethiopian mobile numbers only (09/07, 10 digits; or 251 + 9 digits). Anything else is unreadable. */
export function parsePhone(raw: string | null): { phone: string | null; unreadable: boolean } {
  if (raw == null || raw.trim() === "") return { phone: null, unreadable: false };
  const d = asciiDigits(raw).replace(/[\s\-().]/g, "").replace(/^\+/, "");
  const m = /^(?:251|0)?([79]\d{8})$/.exec(d);
  return m ? { phone: `251${m[1]}`, unreadable: false } : { phone: null, unreadable: true };
}

function cleanName(raw: string): string {
  return raw.normalize("NFC").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LEN);
}

const LOW_CONFIDENCE = 0.6;

/** Checks and cleans one reading of one page. `text` is the reader's raw answer. */
export function parseExtraction(text: string, kind: ImportKind): ExtractionResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: "not_json" };
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray((data as { rows?: unknown }).rows)) {
    return { ok: false, reason: "wrong_shape" };
  }
  const rawRows = (data as { rows: unknown[] }).rows;
  if (rawRows.length > MAX_ROWS_PER_PAGE) return { ok: false, reason: "too_many_rows" };
  const rows: ExtractedRow[] = [];
  const seen = new Map<string, ExtractedRow>();
  for (const r of rawRows) {
    if (!r || typeof r !== "object") return { ok: false, reason: "wrong_shape" };
    const o = r as Record<string, unknown>;
    if (typeof o.name !== "string" || typeof o.amount !== "string") return { ok: false, reason: "wrong_shape" };
    const name = cleanName(o.name);
    const amountText = o.amount.trim();
    if (!name && !amountText) continue; // blank line on the page
    const conf = typeof o.confidence === "number" && Number.isFinite(o.confidence) ? Math.min(1, Math.max(0, o.confidence)) : 0;
    const value = parseAmount(amountText, kind);
    const ph = parsePhone(typeof o.phone === "string" ? o.phone : null);
    const dateText = typeof o.date === "string" && o.date.trim() ? cleanName(o.date).slice(0, 40) : null;
    const flags: RowFlag[] = [];
    if (conf < LOW_CONFIDENCE) flags.push("low_confidence");
    if (value === null) flags.push("amount_unreadable");
    if (!name) flags.push("name_missing");
    if (ph.unreadable) flags.push("phone_unreadable");
    const row: ExtractedRow = { line: rows.length + 1, name, value, phone: ph.phone, dateText, confidence: conf, flags };
    const key = name.toLowerCase();
    const first = key ? seen.get(key) : undefined;
    if (first) {
      if (!first.flags.includes("duplicate_name")) first.flags.push("duplicate_name");
      row.flags.push("duplicate_name");
    } else if (key) {
      seen.set(key, row);
    }
    rows.push(row);
  }
  if (rows.length === 0) return { ok: false, reason: "empty_page" };
  return { ok: true, rows, needsReview: rows.filter((r) => r.flags.length > 0).length };
}
