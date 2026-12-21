/**
 * Notebook camera, quality gate: scores readings of real notebook pages against what is really written on them.
 *
 * A test set is a folder (kept OUT of the repo: real pages hold real customers' names and phones) with, per page,
 * a photo and a `<id>.json` truth file in the shape of `EvalPage`: every line as the owner would confirm it.
 * `scoreSet` lines each reading up with its truth page (in page order, so a skipped or invented line does not
 * shift the rest), and reports per field:
 *   rows    — share of the true lines the reading found at all (row detection);
 *   amount  — share of the true lines whose amount came out exactly right (in santim / whole units);
 *   name    — share of the true lines whose name came out exactly right (spacing, case, punctuation ignored);
 *   phone   — share of the true lines with a phone where the phone came out exactly right;
 *   invented — lines the reading added that are not on the page.
 * `gateVerdict` passes only with enough pages and both thresholds met (amount ≥ 85 %, rows ≥ 95 % by default).
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import type { ExtractedRow } from "./notebook-extract";
import { parsePhone } from "./notebook-extract";
import type { ImportKind } from "./notebook-import";

export type ExpectedRow = {
  name: string;
  /** customer_balances: santim owed; stock_count: whole units. */
  value: number;
  /** As written, any common form (09.., +251..); null or absent when the line has none. */
  phone?: string | null;
};

export type EvalPage = {
  id: string;
  kind: ImportKind;
  /** Photo file name inside the test-set folder. */
  photo: string;
  rows: ExpectedRow[];
};

export type Thresholds = { amount: number; rows: number; minPages: number };
export const DEFAULT_THRESHOLDS: Thresholds = { amount: 0.85, rows: 0.95, minPages: 5 };

export type FieldScore = { right: number; of: number };

export type PageScore = {
  id: string;
  /** False when the reading failed outright (not JSON, empty page, ...): every line counts as missed. */
  read: boolean;
  failure?: string;
  rows: FieldScore;
  amount: FieldScore;
  name: FieldScore;
  phone: FieldScore;
  invented: number;
  /** True line numbers (from 1) the reading missed, and wrong amounts, for tuning the instruction. */
  missedLines: number[];
  wrongAmountLines: number[];
};

export type SetScore = Omit<PageScore, "id" | "read" | "failure" | "missedLines" | "wrongAmountLines"> & {
  pages: PageScore[];
  failedReads: number;
};

export type Verdict = { pass: boolean; reasons: string[] };

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const PHOTO_RE = /^[a-z0-9][a-z0-9_.-]{0,99}\.(jpe?g|png|webp|heic)$/i;

/** Checks one truth file. Returns the page, or the first problem found (so a typo never scores silently). */
export function parseEvalPage(json: unknown): { ok: true; page: EvalPage } | { ok: false; problem: string } {
  if (!json || typeof json !== "object" || Array.isArray(json)) return { ok: false, problem: "not an object" };
  const o = json as Record<string, unknown>;
  if (typeof o.id !== "string" || !ID_RE.test(o.id)) return { ok: false, problem: "id: letters, digits, - or _" };
  if (o.kind !== "customer_balances" && o.kind !== "stock_count") return { ok: false, problem: "kind" };
  if (typeof o.photo !== "string" || !PHOTO_RE.test(o.photo) || o.photo.includes("..")) return { ok: false, problem: "photo" };
  if (!Array.isArray(o.rows) || o.rows.length === 0) return { ok: false, problem: "rows: at least one line" };
  const rows: ExpectedRow[] = [];
  for (const [i, r] of o.rows.entries()) {
    if (!r || typeof r !== "object") return { ok: false, problem: `rows[${i}]` };
    const x = r as Record<string, unknown>;
    if (typeof x.name !== "string" || !x.name.trim()) return { ok: false, problem: `rows[${i}].name` };
    if (typeof x.value !== "number" || !Number.isSafeInteger(x.value) || x.value < 0) {
      return { ok: false, problem: `rows[${i}].value: whole santim or units` };
    }
    if (x.phone != null && (typeof x.phone !== "string" || parsePhone(x.phone).phone === null)) {
      return { ok: false, problem: `rows[${i}].phone` };
    }
    rows.push({ name: x.name, value: x.value, phone: (x.phone as string | null | undefined) ?? null });
  }
  return { ok: true, page: { id: o.id, kind: o.kind, photo: o.photo, rows } };
}

/** Spacing, case and punctuation do not count as a wrong name; letters do. */
export function normalizeName(s: string): string {
  return s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 1 for the same name, 0 for nothing in common; counted in characters (Ge'ez syllables count as one). */
export function nameSimilarity(a: string, b: string): number {
  const x = [...normalizeName(a)];
  const y = [...normalizeName(b)];
  const len = Math.max(x.length, y.length);
  return len === 0 ? 0 : 1 - levenshtein(x, y) / len;
}

const MIN_SIMILAR = 0.6;
const MIN_SIMILAR_SAME_AMOUNT = 0.3;

function pairScore(e: ExpectedRow, r: ExtractedRow): number {
  const sim = nameSimilarity(e.name, r.name);
  const sameAmount = r.value !== null && r.value === e.value;
  if (sim < (sameAmount ? MIN_SIMILAR_SAME_AMOUNT : MIN_SIMILAR)) return -1;
  return sim + (sameAmount ? 0.5 : 0);
}

/**
 * Lines up true lines with read lines, keeping page order (a reading never reorders a notebook).
 * Returns, per true line, the index of its read line or -1 when the reading missed it.
 */
export function alignRows(expected: ExpectedRow[], read: ExtractedRow[]): number[] {
  const n = expected.length;
  const m = read.length;
  const best: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const s = pairScore(expected[i], read[j]);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], s >= 0 ? s + best[i + 1][j + 1] : -Infinity);
    }
  }
  const out = new Array<number>(n).fill(-1);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const s = pairScore(expected[i], read[j]);
    if (s >= 0 && best[i][j] === s + best[i + 1][j + 1]) {
      out[i] = j;
      i++;
      j++;
    } else if (best[i][j] === best[i + 1][j]) {
      i++;
    } else {
      j++;
    }
  }
  return out;
}

/** One page: `reading` is parseExtraction's rows, or a failure reason when the reading failed outright. */
export function scorePage(page: EvalPage, reading: ExtractedRow[] | { failure: string }): PageScore {
  const n = page.rows.length;
  const withPhone = page.rows.filter((r) => r.phone).length;
  const base = {
    id: page.id,
    rows: { right: 0, of: n },
    amount: { right: 0, of: n },
    name: { right: 0, of: n },
    phone: { right: 0, of: withPhone },
    invented: 0,
    missedLines: [] as number[],
    wrongAmountLines: [] as number[],
  };
  if (!Array.isArray(reading)) {
    return { ...base, read: false, failure: reading.failure, missedLines: page.rows.map((_, i) => i + 1) };
  }
  const match = alignRows(page.rows, reading);
  match.forEach((j, i) => {
    const e = page.rows[i];
    if (j < 0) {
      base.missedLines.push(i + 1);
      return;
    }
    const r = reading[j];
    base.rows.right++;
    if (r.value === e.value) base.amount.right++;
    else base.wrongAmountLines.push(i + 1);
    if (normalizeName(r.name) === normalizeName(e.name)) base.name.right++;
    if (e.phone && r.phone !== null && r.phone === parsePhone(e.phone).phone) base.phone.right++;
  });
  base.invented = reading.length - base.rows.right;
  return { ...base, read: true };
}

const add = (a: FieldScore, b: FieldScore): FieldScore => ({ right: a.right + b.right, of: a.of + b.of });

/** The whole test set. `readings` is keyed by page id; a page with no reading counts as a failed read. */
export function scoreSet(pages: EvalPage[], readings: Map<string, ExtractedRow[] | { failure: string }>): SetScore {
  const scored = pages.map((p) => scorePage(p, readings.get(p.id) ?? { failure: "no_reading" }));
  const zero = { right: 0, of: 0 };
  return scored.reduce<SetScore>(
    (t, s) => ({
      ...t,
      rows: add(t.rows, s.rows),
      amount: add(t.amount, s.amount),
      name: add(t.name, s.name),
      phone: add(t.phone, s.phone),
      invented: t.invented + s.invented,
      failedReads: t.failedReads + (s.read ? 0 : 1),
    }),
    { pages: scored, rows: zero, amount: zero, name: zero, phone: zero, invented: 0, failedReads: 0 },
  );
}

export const share = (f: FieldScore): number => (f.of === 0 ? 1 : f.right / f.of);

export function gateVerdict(score: SetScore, t: Thresholds = DEFAULT_THRESHOLDS): Verdict {
  const reasons: string[] = [];
  if (score.pages.length < t.minPages) reasons.push(`only ${score.pages.length} pages, the gate needs ${t.minPages}`);
  if (share(score.amount) < t.amount) reasons.push(`amount ${pct(share(score.amount))} < ${pct(t.amount)}`);
  if (share(score.rows) < t.rows) reasons.push(`rows ${pct(share(score.rows))} < ${pct(t.rows)}`);
  return { pass: reasons.length === 0, reasons };
}

function pct(x: number): string {
  return `${(Math.floor(x * 1000) / 10).toFixed(1)}%`;
}

function cell(f: FieldScore): string {
  return f.of === 0 ? "—" : `${pct(share(f))} (${f.right}/${f.of})`;
}

/** Plain-text table: one line per page, then the totals and the verdict. Never prints names or phones. */
export function formatReport(score: SetScore, verdict: Verdict): string {
  const head = ["page", "rows", "amount", "name", "phone", "invented", "missed lines", "wrong amounts"];
  const line = (s: Pick<PageScore, "rows" | "amount" | "name" | "phone" | "invented">, label: string, extra: string[]) => [
    label,
    cell(s.rows),
    cell(s.amount),
    cell(s.name),
    cell(s.phone),
    String(s.invented),
    ...extra,
  ];
  const rows = score.pages.map((p) =>
    line(p, p.read ? p.id : `${p.id} (failed: ${p.failure})`, [p.missedLines.join(",") || "-", p.wrongAmountLines.join(",") || "-"]),
  );
  rows.push(line(score, "TOTAL", ["", ""]));
  const widths = head.map((h, c) => Math.max(h.length, ...rows.map((r) => r[c].length)));
  const fmt = (r: string[]) => r.map((v, c) => v.padEnd(widths[c])).join("  ").trimEnd();
  return [
    fmt(head),
    ...rows.map(fmt),
    "",
    verdict.pass ? "GATE: PASS" : `GATE: FAIL — ${verdict.reasons.join("; ")}`,
  ].join("\n");
}
