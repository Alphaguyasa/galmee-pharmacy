/**
 * Notebook camera, review step: the owner checks every read line beside the photo, fixes what was misread,
 * leaves out what should not be imported, and only then confirms. This file holds the rules of that screen;
 * the confirm call itself (opening balances / stock counts) is a later step.
 *
 * A row can be confirmed only when its name and amount are readable (and its phone, if one is given).
 * "Low confidence" and "same name twice" never block: they only ask for a second look until the row is edited
 * or explicitly marked as checked.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import type { EthLang } from "./eth-calendar";
import { MAX_NAME_LEN, parseAmount, parsePhone, type ExtractedRow, type RowFlag } from "./notebook-extract";
import type { ImportKind } from "./notebook-import";

export type ReviewRow = ExtractedRow & { include: boolean; checked: boolean; valueText: string; phoneText: string };

const BLOCKING: RowFlag[] = ["amount_unreadable", "name_missing", "phone_unreadable"];

function formatValue(value: number | null, kind: ImportKind): string {
  if (value === null) return "";
  return kind === "stock_count" ? String(value) : (value / 100).toFixed(2).replace(/\.00$/, "");
}

function withDuplicates(rows: ReviewRow[]): ReviewRow[] {
  const count = new Map<string, number>();
  for (const r of rows) if (r.include && r.name) count.set(r.name.toLowerCase(), (count.get(r.name.toLowerCase()) ?? 0) + 1);
  return rows.map((r) => {
    const dup = r.include && !!r.name && (count.get(r.name.toLowerCase()) ?? 0) > 1;
    const flags = r.flags.filter((f) => f !== "duplicate_name");
    return { ...r, flags: dup ? [...flags, "duplicate_name"] : flags };
  });
}

export function startReview(rows: ExtractedRow[], kind: ImportKind): ReviewRow[] {
  return withDuplicates(
    rows.map((r) => ({ ...r, flags: [...r.flags], include: true, checked: false, valueText: formatValue(r.value, kind), phoneText: r.phone ? `+${r.phone}` : "" })),
  );
}

/** Applies the owner's correction to one line and re-checks it. An edited line counts as checked. */
export function editRow(
  rows: ReviewRow[],
  line: number,
  patch: { name?: string; valueText?: string; phoneText?: string },
  kind: ImportKind,
): ReviewRow[] {
  return withDuplicates(
    rows.map((r) => {
      if (r.line !== line) return r;
      const name = patch.name !== undefined ? patch.name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LEN) : r.name;
      const valueText = patch.valueText ?? r.valueText;
      const phoneText = patch.phoneText ?? r.phoneText;
      const value = parseAmount(valueText, kind);
      const ph = parsePhone(phoneText);
      const flags: RowFlag[] = [];
      if (value === null) flags.push("amount_unreadable");
      if (!name) flags.push("name_missing");
      if (ph.unreadable) flags.push("phone_unreadable");
      return { ...r, name, valueText, phoneText, value, phone: ph.phone, flags, checked: true };
    }),
  );
}

export function setIncluded(rows: ReviewRow[], line: number, include: boolean): ReviewRow[] {
  return withDuplicates(rows.map((r) => (r.line === line ? { ...r, include } : r)));
}

/** "Looks right": clears the soft warnings of a line without changing it. */
export function markChecked(rows: ReviewRow[], line: number): ReviewRow[] {
  return rows.map((r) => (r.line === line ? { ...r, checked: true } : r));
}

export function isBlocking(r: ReviewRow): boolean {
  return r.include && r.flags.some((f) => BLOCKING.includes(f));
}

export function needsLook(r: ReviewRow): boolean {
  return r.include && !r.checked && r.flags.some((f) => !BLOCKING.includes(f));
}

export type ReviewSummary = { included: number; total: number; blocking: number; toLook: number; canConfirm: boolean };

export function reviewSummary(rows: ReviewRow[]): ReviewSummary {
  const inc = rows.filter((r) => r.include);
  const blocking = inc.filter(isBlocking).length;
  const toLook = inc.filter(needsLook).length;
  return {
    included: inc.length,
    total: inc.reduce((s, r) => s + (r.value ?? 0), 0),
    blocking,
    toLook,
    canConfirm: inc.length > 0 && blocking === 0 && toLook === 0,
  };
}

export type ConfirmRow = { line: number; name: string; value: number; phone: string | null };

/** The rows that go to the confirm call. Throws when the screen should not have offered confirm. */
export function confirmRows(rows: ReviewRow[]): ConfirmRow[] {
  if (!reviewSummary(rows).canConfirm) throw new Error("review_not_finished");
  return rows.filter((r) => r.include).map((r) => ({ line: r.line, name: r.name, value: r.value as number, phone: r.phone }));
}

export type ReviewStrings = { flags: Record<RowFlag, string>; checked: string; leaveOut: string; putBack: string; confirm: (n: number) => string; blocking: (n: number) => string; toLook: (n: number) => string };

const STRINGS: Record<EthLang, ReviewStrings> = {
  en: {
    flags: {
      low_confidence: "Hard to read: check against the photo",
      amount_unreadable: "Amount not readable: type it",
      name_missing: "Name missing: type it",
      phone_unreadable: "Phone not readable: fix or clear it",
      duplicate_name: "Same name appears twice",
    },
    checked: "Looks right",
    leaveOut: "Leave out",
    putBack: "Put back",
    confirm: (n) => `Confirm ${n} ${n === 1 ? "line" : "lines"}`,
    blocking: (n) => `${n} ${n === 1 ? "line needs" : "lines need"} fixing`,
    toLook: (n) => `${n} ${n === 1 ? "line" : "lines"} to check against the photo`,
  },
  am: {
    flags: {
      low_confidence: "ለማንበብ አስቸጋሪ ነው፤ ከፎቶው ጋር ያረጋግጡ",
      amount_unreadable: "መጠኑ አይነበብም፤ ይጻፉት",
      name_missing: "ስም የለም፤ ይጻፉት",
      phone_unreadable: "ስልኩ አይነበብም፤ ያስተካክሉ ወይም ያጥፉ",
      duplicate_name: "ተመሳሳይ ስም ሁለት ጊዜ አለ",
    },
    checked: "ትክክል ነው",
    leaveOut: "ተወው",
    putBack: "መልስ",
    confirm: (n) => `${n} መስመር አረጋግጥ`,
    blocking: (n) => `${n} መስመር መስተካከል አለበት`,
    toLook: (n) => `${n} መስመር ከፎቶው ጋር ይመልከቱ`,
  },
  om: {
    flags: {
      low_confidence: "Dubbisuun ulfaata: suuraa waliin mirkaneessaa",
      amount_unreadable: "Hammi hin dubbifamu: barreessaa",
      name_missing: "Maqaan hin jiru: barreessaa",
      phone_unreadable: "Bilbilli hin dubbifamu: sirreessaa ykn haqaa",
      duplicate_name: "Maqaan tokko si'a lama jira",
    },
    checked: "Sirrii dha",
    leaveOut: "Dhiisi",
    putBack: "Deebisi",
    confirm: (n) => `Sarara ${n} mirkaneessi`,
    blocking: (n) => `Sararri ${n} sirreeffamuu qaba`,
    toLook: (n) => `Sarara ${n} suuraa waliin ilaalaa`,
  },
};

export function reviewStrings(lang: string): ReviewStrings {
  return STRINGS[(lang === "am" || lang === "om" ? lang : "en") as EthLang];
}
