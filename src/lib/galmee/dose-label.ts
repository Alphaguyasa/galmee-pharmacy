/**
 * Galmee dose labels: the sticker that goes on a medicine box at the counter.
 *
 * The instruction sentence is never typed: it is composed from structured
 * fields (how much, which unit, how many times a day, food, how many days)
 * using the word tables below, so the printed Amharic and Afaan Oromo are the
 * same reviewed words every time. Only the optional note is printed as typed,
 * on its own line under the sentence.
 *
 * Self-contained like the rest of src/lib/galmee: other apps copy it unchanged.
 * Numbers stay Western digits, as on receipts.
 */

export type DoseLang = "en" | "am" | "om";
export const DOSE_UNITS = ["tablet", "capsule", "ml", "drop", "puff", "sachet", "application"] as const;
export type DoseUnit = (typeof DOSE_UNITS)[number];
export const FOOD_RELATIONS = ["before", "after", "with", "any", "empty_stomach"] as const;
export type FoodRelation = (typeof FOOD_RELATIONS)[number];

export type DoseFields = {
  qty: number;
  unit: DoseUnit;
  timesPerDay: number;
  food?: FoodRelation;
  /** Empty for medicines taken with no end date. */
  days?: number | null;
};

export type DoseLabelData = DoseFields & {
  tenantName: string;
  patient: string;
  /** Item name as sold, in the label's language when the app has it. */
  drug: string;
  note?: string | null;
  lang: DoseLang;
  /** Already formatted, Ethiopian calendar. */
  ethDate: string;
};

/** Same limits as the database checks on ph_dose_labels, so the form refuses what the server would. */
export const DOSE_LIMITS = { qtyMax: 20, timesMin: 1, timesMax: 6, daysMin: 1, daysMax: 90, patientMax: 60, noteMax: 120 } as const;

export type DoseField = "patient" | "qty" | "unit" | "times" | "food" | "days" | "note" | "lang";

/** The first field that is not acceptable, or null. Field names match the server's `bad_label:<field>` errors. */
export function checkDoseLabel(x: {
  patient: string;
  qty: number;
  unit: string;
  timesPerDay: number;
  food?: string | null;
  days?: number | null;
  note?: string | null;
  lang?: string | null;
}): DoseField | null {
  const patient = (x.patient ?? "").trim();
  if (patient.length < 1 || patient.length > DOSE_LIMITS.patientMax) return "patient";
  if (!Number.isFinite(x.qty) || x.qty <= 0 || x.qty > DOSE_LIMITS.qtyMax) return "qty";
  if (!(DOSE_UNITS as readonly string[]).includes(x.unit)) return "unit";
  if (!Number.isInteger(x.timesPerDay) || x.timesPerDay < DOSE_LIMITS.timesMin || x.timesPerDay > DOSE_LIMITS.timesMax) return "times";
  if (!(FOOD_RELATIONS as readonly string[]).includes(x.food ?? "any")) return "food";
  if (x.days != null && (!Number.isInteger(x.days) || x.days < DOSE_LIMITS.daysMin || x.days > DOSE_LIMITS.daysMax)) return "days";
  if (x.note != null && x.note.length > DOSE_LIMITS.noteMax) return "note";
  if (!["am", "om", "en"].includes(x.lang ?? "am")) return "lang";
  return null;
}

type Words = {
  unit: Record<DoseUnit, [one: string, many: string]>;
  food: Record<FoodRelation, string>;
  patient: string;
  drug: string;
  brand: string;
  compose: (q: string, unit: string, times: number, food: string, days: number | null) => string;
};

const qtyFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function joinWords(...parts: string[]) {
  return parts.filter((p) => p !== "").join(" ");
}

const WORDS: Record<DoseLang, Words> = {
  en: {
    unit: {
      tablet: ["tablet", "tablets"],
      capsule: ["capsule", "capsules"],
      ml: ["ml", "ml"],
      drop: ["drop", "drops"],
      puff: ["puff", "puffs"],
      sachet: ["sachet", "sachets"],
      application: ["application", "applications"],
    },
    food: { before: "before food", after: "after food", with: "with food", any: "", empty_stomach: "on an empty stomach" },
    patient: "Patient",
    drug: "Medicine",
    brand: "Galmee",
    compose: (q, unit, times, food, days) =>
      joinWords(
        q,
        unit,
        times === 1 ? "once a day" : times === 2 ? "twice a day" : `${times} times a day`,
        food,
        days == null ? "" : days === 1 ? "for 1 day" : `for ${days} days`,
      ),
  },
  am: {
    unit: {
      tablet: ["እንክብል", "እንክብል"],
      capsule: ["ካፕሱል", "ካፕሱል"],
      ml: ["ሚሊ ሊትር", "ሚሊ ሊትር"],
      drop: ["ጠብታ", "ጠብታ"],
      puff: ["እስትንፋስ", "እስትንፋስ"],
      sachet: ["ከረጢት", "ከረጢት"],
      application: ["መቀባት", "መቀባት"],
    },
    food: { before: "ከምግብ በፊት", after: "ከምግብ በኋላ", with: "ከምግብ ጋር", any: "", empty_stomach: "በባዶ ሆድ" },
    patient: "ታካሚ",
    drug: "መድኃኒት",
    brand: "ገልሜ",
    compose: (q, unit, times, food, days) =>
      joinWords(q, unit, "በቀን", String(times), "ጊዜ", food, days == null ? "" : `ለ ${days} ቀን`),
  },
  om: {
    unit: {
      tablet: ["kiniinii", "kiniinii"],
      capsule: ["kaapsulii", "kaapsulii"],
      ml: ["ml", "ml"],
      drop: ["copha", "copha"],
      puff: ["afuura", "afuura"],
      sachet: ["qodaa", "qodaa"],
      application: ["dibata", "dibata"],
    },
    food: { before: "nyaata dura", after: "nyaata booda", with: "nyaata waliin", any: "", empty_stomach: "garaa duwwaa irratti" },
    patient: "Dhukkubsataa",
    drug: "Qoricha",
    brand: "Galmee",
    compose: (q, unit, times, food, days) =>
      joinWords(q, unit, "guyyaatti", `si'a ${times}`, food, days == null ? "" : `guyyoota ${days}`),
  },
};

function words(lang: string): Words {
  return WORDS[lang as DoseLang] ?? WORDS.en;
}

/** The instruction sentence, e.g. "1 እንክብል በቀን 3 ጊዜ ከምግብ በኋላ ለ 5 ቀን". Unknown languages fall back to English. */
export function doseSentence(f: DoseFields, lang: string): string {
  const w = words(lang);
  const [one, many] = w.unit[f.unit] ?? [f.unit, f.unit];
  return w.compose(qtyFormat.format(f.qty), f.qty === 1 ? one : many, f.timesPerDay, w.food[f.food ?? "any"] ?? "", f.days ?? null);
}

/** Unit name for chips and steppers in the label form. */
export function doseUnitWord(unit: DoseUnit, lang: string, qty = 2): string {
  const [one, many] = words(lang).unit[unit];
  return qty === 1 ? one : many;
}

/** Food words for chips; "any" has no printed words, so the caller supplies its own chip text. */
export function foodWords(food: FoodRelation, lang: string): string {
  return words(lang).food[food];
}

export type DoseLabelModel = {
  lang: DoseLang;
  tenant: string;
  sentence: string;
  note: string | null;
  rows: { label: string; value: string }[];
  footer: string;
};

/** Everything the printed sticker shows, in print order. */
export function doseLabelModel(d: DoseLabelData): DoseLabelModel {
  const lang: DoseLang = d.lang in WORDS ? d.lang : "en";
  const w = WORDS[lang];
  const note = d.note?.trim() ? d.note.trim() : null;
  return {
    lang,
    tenant: d.tenantName.trim(),
    sentence: doseSentence(d, lang),
    note,
    rows: [
      { label: w.patient, value: d.patient.trim() },
      { label: w.drug, value: d.drug.trim() },
    ],
    footer: `${d.ethDate} · ${w.brand}`,
  };
}
