/**
 * Exam-day pack (driving schools, DR1): from one readiness payload, the batch manifest the registrar holds in the
 * queue at the transport office (one row per student, ✓ / ✗ / W per requirement, signature box) and one cover
 * sheet per student (the office intake fields, two photo boxes, the checklist, documents attached). Text only;
 * the layout is `src/components/galmee/exam-pack.tsx`. The screen's language is primary; when it is not English,
 * the fixed labels carry a small English line under them, because the office clerk may read either.
 */
import { formatEthDay, type EthLang } from "./eth-calendar";

export type ExamCheckState = "ok" | "missing" | "waived";

export type ExamPackRequirement = { id: string; name: string; nameAm?: string | null; nameOm?: string | null };

export type ExamPackStudent = {
  id: string;
  name: string;
  fatherName?: string | null;
  /** 'YYYY-MM-DD'; a blank line is printed when unknown. */
  birthDay?: string | null;
  licenseClass?: string | null;
  nationalId?: string | null;
  phone?: string | null;
  /** Readiness per requirement id (from dr_exam_readiness); a requirement with no cell counts as missing. */
  cells: Record<string, { state: ExamCheckState; note?: string | null; reason?: string | null } | undefined>;
  documentsAttached?: number | null;
};

export type ExamPackInput = {
  lang: string;
  school: { name: string; tin?: string | null; phone?: string | null };
  /** Exam kind as the app names it ("Theory", "Practical"). */
  examLabel: string;
  examDay: string;
  office?: string | null;
  requirements: ExamPackRequirement[];
  students: ExamPackStudent[];
  /** 'YYYY-MM-DD' the pack was printed. */
  printedDay: string;
};

type Label = { text: string; en: string | null };

export type ExamPackCell = { mark: "✓" | "✗" | "W"; state: ExamCheckState; spoken: string; note: string | null };

export type ExamPackModel = {
  lang: EthLang;
  school: string;
  tinLine: string | null;
  phone: string | null;
  examLine: string;
  dateLine: string;
  officeLine: string | null;
  printedLine: string;
  manifest: {
    title: Label;
    cols: { no: Label; name: Label; licenseClass: Label; ready: Label; signature: Label };
    requirements: { id: string; name: string }[];
    rows: { no: number; name: string; licenseClass: string; cells: ExamPackCell[]; ready: boolean; readyText: string }[];
    totals: string;
    legend: string;
    registrar: Label;
  };
  covers: {
    id: string;
    title: Label;
    fields: { label: Label; value: string }[];
    photos: Label;
    checklistTitle: Label;
    checklist: { name: string; cell: ExamPackCell }[];
    documents: string;
    ready: boolean;
    readyText: string;
    signatures: Label[];
  }[];
};

type Words = {
  manifest: string;
  cover: string;
  no: string;
  name: string;
  father: string;
  birth: string;
  licenseClass: string;
  nationalId: string;
  phone: string;
  exam: string;
  ready: string;
  signature: string;
  photos: string;
  checklist: string;
  registrar: string;
  student: string;
  tin: (t: string) => string;
  office: (o: string) => string;
  printed: (d: string) => string;
  documents: (n: number) => string;
  totals: (ready: number, all: number) => string;
  legend: string;
  yes: string;
  notReady: string;
  spoken: Record<ExamCheckState, string>;
  waived: (note: string) => string;
  noBirth: string;
};

const WORDS: Record<EthLang, Words> = {
  en: {
    manifest: "Exam list",
    cover: "Exam registration cover sheet",
    no: "#",
    name: "Full name",
    father: "Father's name",
    birth: "Date of birth",
    licenseClass: "Licence class",
    nationalId: "ID number",
    phone: "Phone",
    exam: "Exam",
    ready: "Ready",
    signature: "Signature",
    photos: "Staple 2 photos here",
    checklist: "Documents and checks",
    registrar: "Registrar",
    student: "Student",
    tin: (t) => `TIN: ${t}`,
    office: (o) => `Office: ${o}`,
    printed: (d) => `Printed ${d}`,
    documents: (n) => `Documents attached: ${n}`,
    totals: (r, a) => `${r} of ${a} students ready`,
    legend: "✓ done   ✗ missing   W waived",
    yes: "Yes",
    notReady: "No",
    spoken: { ok: "done", missing: "missing", waived: "waived" },
    waived: (n) => `waived: ${n}`,
    noBirth: "no date of birth",
  },
  am: {
    manifest: "የፈተና ዝርዝር",
    cover: "የፈተና ምዝገባ መሸፈኛ ገጽ",
    no: "ተ.ቁ.",
    name: "ሙሉ ስም",
    father: "የአባት ስም",
    birth: "የትውልድ ቀን",
    licenseClass: "የመንጃ ፈቃድ ደረጃ",
    nationalId: "የመታወቂያ ቁጥር",
    phone: "ስልክ",
    exam: "ፈተና",
    ready: "ዝግጁ",
    signature: "ፊርማ",
    photos: "2 ፎቶ እዚህ ይያያዝ",
    checklist: "ሰነዶች እና ማረጋገጫዎች",
    registrar: "መዝጋቢ",
    student: "ተማሪ",
    tin: (t) => `የግብር ከፋይ መለያ ቁጥር፦ ${t}`,
    office: (o) => `ቢሮ፦ ${o}`,
    printed: (d) => `የታተመው፦ ${d}`,
    documents: (n) => `የተያያዙ ሰነዶች፦ ${n}`,
    totals: (r, a) => `ከ${a} ተማሪዎች ${r} ዝግጁ`,
    legend: "✓ ተሟልቷል   ✗ ይጎድላል   W ታልፏል",
    yes: "አዎ",
    notReady: "አይደለም",
    spoken: { ok: "ተሟልቷል", missing: "ይጎድላል", waived: "ታልፏል" },
    waived: (n) => `ታልፏል፦ ${n}`,
    noBirth: "የትውልድ ቀን የለም",
  },
  om: {
    manifest: "Tarree qormaataa",
    cover: "Fuula haguuggii galmee qormaataa",
    no: "T.L.",
    name: "Maqaa guutuu",
    father: "Maqaa abbaa",
    birth: "Guyyaa dhalootaa",
    licenseClass: "Sadarkaa hayyama konkolaachisuu",
    nationalId: "Lakkoofsa eenyummaa",
    phone: "Bilbila",
    exam: "Qormaata",
    ready: "Qophaa'e",
    signature: "Mallattoo",
    photos: "Suuraa 2 asitti maxxansi",
    checklist: "Sanadoota fi mirkaneessa",
    registrar: "Galmeessaa",
    student: "Barataa",
    tin: (t) => `TIN: ${t}`,
    office: (o) => `Waajjira: ${o}`,
    printed: (d) => `Kan maxxanfame: ${d}`,
    documents: (n) => `Sanadoota walitti qabsiifaman: ${n}`,
    totals: (r, a) => `Barattoota ${a} keessaa ${r} qophaa'aniiru`,
    legend: "✓ guutameera   ✗ hin jiru   W dhiifameera",
    yes: "Eeyyee",
    notReady: "Lakki",
    spoken: { ok: "guutameera", missing: "hin jiru", waived: "dhiifameera" },
    waived: (n) => `dhiifameera: ${n}`,
    noBirth: "guyyaan dhalootaa hin jiru",
  },
};

const MARK: Record<ExamCheckState, ExamPackCell["mark"]> = { ok: "✓", missing: "✗", waived: "W" };

const clip = (s: string | null | undefined, max: number) => {
  const v = (s ?? "").replace(/\s+/g, " ").trim();
  return v.length > max ? `${v.slice(0, max - 1)}…` : v;
};

const isDay = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** "22/12/2026": the Gregorian day the office forms use next to the Ethiopian one. */
export function gregorianDay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** "Tahsas 13, 2019 E.C. (22/12/2026)". */
export function bothDates(iso: string, lang: EthLang): string {
  return `${formatEthDay(iso, lang)} (${gregorianDay(iso)})`;
}

/** The requirement's name in the screen's language, falling back to the main name. */
export function requirementName(r: ExamPackRequirement, lang: string): string {
  const local = lang === "am" ? r.nameAm : lang === "om" ? r.nameOm : null;
  return clip(local || r.name, 80);
}

/** Builds the whole pack, students in the order given (the exam screen's order). */
export function examPackModel(input: ExamPackInput): ExamPackModel {
  const lang: EthLang = input.lang === "am" || input.lang === "om" ? input.lang : "en";
  const w = WORDS[lang];
  const en = WORDS.en;
  const label = (key: keyof Words): Label => ({ text: w[key] as string, en: lang === "en" ? null : (en[key] as string) });
  const reqs = input.requirements.map((r) => ({ id: r.id, name: requirementName(r, lang) }));

  const cellOf = (s: ExamPackStudent, id: string): ExamPackCell => {
    const c = s.cells[id];
    const state: ExamCheckState = c?.state === "ok" || c?.state === "waived" ? c.state : "missing";
    const note = state === "waived" && c?.note ? w.waived(clip(c.note, 120)) : c?.reason === "no_birth_date" ? w.noBirth : null;
    return { mark: MARK[state], state, spoken: w.spoken[state], note };
  };

  const students = input.students.map((s, i) => {
    const cells = reqs.map((r) => cellOf(s, r.id));
    const ready = cells.every((c) => c.state !== "missing");
    return { s, i, cells, ready };
  });
  const readyCount = students.filter((x) => x.ready).length;
  const examLine = `${clip(input.examLabel, 60)} · ${bothDates(input.examDay, lang)}`;
  const office = clip(input.office, 80);

  return {
    lang,
    school: clip(input.school.name, 80),
    tinLine: input.school.tin ? w.tin(clip(input.school.tin, 20)) : null,
    phone: input.school.phone ? clip(input.school.phone, 20) : null,
    examLine,
    dateLine: bothDates(input.examDay, lang),
    officeLine: office ? w.office(office) : null,
    printedLine: w.printed(bothDates(input.printedDay, lang)),
    manifest: {
      title: label("manifest"),
      cols: { no: label("no"), name: label("name"), licenseClass: label("licenseClass"), ready: label("ready"), signature: label("signature") },
      requirements: reqs,
      rows: students.map(({ s, i, cells, ready }) => ({
        no: i + 1,
        name: clip(s.name, 60),
        licenseClass: clip(s.licenseClass, 30),
        cells,
        ready,
        readyText: ready ? w.yes : w.notReady,
      })),
      totals: w.totals(readyCount, students.length),
      legend: w.legend,
      registrar: label("registrar"),
    },
    covers: students.map(({ s, cells, ready }) => {
      const birth = isDay(s.birthDay) ? bothDates(s.birthDay, lang) : "";
      return {
        id: s.id,
        title: label("cover"),
        fields: [
          { label: label("name"), value: clip(s.name, 60) },
          { label: label("father"), value: clip(s.fatherName, 60) },
          { label: label("birth"), value: birth },
          { label: label("licenseClass"), value: clip(s.licenseClass, 30) },
          { label: label("nationalId"), value: clip(s.nationalId, 30) },
          { label: label("phone"), value: clip(s.phone, 20) },
          { label: label("exam"), value: office ? `${examLine} · ${office}` : examLine },
        ],
        photos: label("photos"),
        checklistTitle: label("checklist"),
        checklist: reqs.map((r, k) => ({ name: r.name, cell: cells[k] })),
        documents: w.documents(Math.max(0, Math.floor(s.documentsAttached ?? 0))),
        ready,
        readyText: `${w.ready}: ${ready ? w.yes : w.notReady}`,
        signatures: [label("registrar"), label("student")],
      };
    }),
  };
}

