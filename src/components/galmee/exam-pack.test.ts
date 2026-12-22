// @vitest-environment jsdom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { axeViolations } from "@/lib/galmee/a11y-check";
import { bothDates, examPackModel, requirementName, type ExamPackInput, type ExamPackStudent } from "@/lib/galmee/exam-pack";
import { ExamPack } from "./exam-pack";

const REQS = [
  { id: "r1", name: "Kebele ID copy", nameAm: "የቀበሌ መታወቂያ ኮፒ", nameOm: "Koppii waraqaa eenyummaa gandaa" },
  { id: "r2", name: "Medical certificate", nameAm: "የሕክምና ማስረጃ" },
  { id: "r3", name: "2 photos", nameAm: "2 ፎቶ" },
  { id: "r4", name: "Eye test", nameAm: "የዓይን ምርመራ" },
  { id: "r5", name: "Fee paid", nameAm: "ክፍያ ተጠናቋል" },
  { id: "r6", name: "18 on exam day", nameAm: "በፈተና ቀን 18 ዓመት" },
];

const NAMES = ["አበበ ከበደ", "ሰላም ታደሰ", "ዮሐንስ መኮንን", "ሔለን ግርማ", "ቢኒያም ተስፋዬ", "ፋጡማ ሙሐመድ", "ዳዊት አለሙ", "ሜሮን ሀይሉ", "ኤፍሬም ገብሬ", "ትዕግስት በቀለ", "ናትናኤል ደሳለኝ", "ሩት ወልዴ", "ሚካኤል አበራ", "ብርቱካን ጫላ", "ሰሎሞን ዘውዱ"];

/** 15 students: the 3rd has no medical certificate, the 7th a waived eye test, the 12th no birth date. */
const STUDENTS: ExamPackStudent[] = NAMES.map((name, i) => {
  const cells: ExamPackStudent["cells"] = Object.fromEntries(REQS.map((r) => [r.id, { state: "ok" as const }]));
  if (i === 2) cells.r2 = { state: "missing" };
  if (i === 6) cells.r4 = { state: "waived", note: "Office accepts last month's test" };
  if (i === 11) cells.r6 = { state: "missing", reason: "no_birth_date" };
  return {
    id: `s${i + 1}`,
    name,
    fatherName: "ከበደ",
    birthDay: i === 11 ? null : "2004-03-15",
    licenseClass: "ደረጃ 1 (አውቶሞቢል)",
    nationalId: `AA-${1000 + i}`,
    phone: "0911 000 000",
    cells,
    documentsAttached: i === 2 ? 3 : 4,
  };
});

const PACK: ExamPackInput = {
  lang: "am",
  school: { name: "ሰላም የአሽከርካሪዎች ማሰልጠኛ", tin: "0012345678", phone: "0911 223 344" },
  examLabel: "ተግባራዊ ፈተና",
  examDay: "2026-12-22",
  office: "የአዲስ አበባ አሽከርካሪ እና ተሽከርካሪ ፈቃድ ባለሥልጣን",
  requirements: REQS,
  students: STUDENTS,
  printedDay: "2026-12-19",
};

const html = (input: Partial<ExamPackInput> & { parts?: "all" | "manifest" | "covers" } = {}) =>
  renderToStaticMarkup(createElement(ExamPack, { ...PACK, id: "pack", ...input }));

describe("examPackModel", () => {
  const m = examPackModel(PACK);

  it("puts the exam day in Ethiopian and Gregorian in the header", () => {
    expect(bothDates("2026-12-22", "am")).toBe("ታኅሣሥ 13, 2019 ዓ.ም. (22/12/2026)");
    expect(m.examLine).toBe("ተግባራዊ ፈተና · ታኅሣሥ 13, 2019 ዓ.ም. (22/12/2026)");
    expect(m.printedLine).toBe("የታተመው፦ ታኅሣሥ 10, 2019 ዓ.ም. (19/12/2026)");
  });

  it("marks ✓ / ✗ / W per requirement and counts who is ready", () => {
    expect(m.manifest.rows).toHaveLength(15);
    expect(m.manifest.rows[0].cells.map((c) => c.mark)).toEqual(["✓", "✓", "✓", "✓", "✓", "✓"]);
    expect(m.manifest.rows[2].cells[1]).toMatchObject({ mark: "✗", state: "missing" });
    expect(m.manifest.rows[6].cells[3]).toMatchObject({ mark: "W", note: "ታልፏል፦ Office accepts last month's test" });
    expect(m.manifest.rows[11].cells[5]).toMatchObject({ mark: "✗", note: "የትውልድ ቀን የለም" });
    // A waived item counts as ready; a missing one does not.
    expect(m.manifest.rows[6].ready).toBe(true);
    expect(m.manifest.rows.filter((r) => !r.ready).map((r) => r.no)).toEqual([3, 12]);
    expect(m.manifest.totals).toBe("ከ15 ተማሪዎች 13 ዝግጁ");
  });

  it("treats a requirement with no readiness row as missing", () => {
    const one = examPackModel({ ...PACK, students: [{ ...STUDENTS[0], cells: {} }] });
    expect(one.manifest.rows[0].cells.every((c) => c.mark === "✗")).toBe(true);
    expect(one.covers[0].ready).toBe(false);
  });

  it("uses the requirement name in the screen's language and English labels under am/om", () => {
    expect(requirementName(REQS[0], "om")).toBe("Koppii waraqaa eenyummaa gandaa");
    expect(requirementName(REQS[1], "om")).toBe("Medical certificate");
    expect(m.manifest.title).toEqual({ text: "የፈተና ዝርዝር", en: "Exam list" });
    expect(examPackModel({ ...PACK, lang: "en" }).manifest.title).toEqual({ text: "Exam list", en: null });
  });

  it("leaves the birth date line blank when unknown, and counts documents", () => {
    expect(m.covers[11].fields.find((f) => f.label.en === "Date of birth")!.value).toBe("");
    expect(m.covers[0].fields.find((f) => f.label.en === "Date of birth")!.value).toBe("መጋቢት 6, 1996 ዓ.ም. (15/03/2004)");
    expect(m.covers[2].documents).toBe("የተያያዙ ሰነዶች፦ 3");
  });
});

describe("ExamPack", () => {
  it("prints the 15-student manifest and one cover sheet per student, in order", () => {
    const out = html();
    expect(out.match(/<section class="exam-manifest/g)).toHaveLength(1);
    const covers = [...out.matchAll(/<h2 id="pack-cover-(s\d+)"/g)].map((x) => x[1]);
    expect(covers).toEqual(STUDENTS.map((s) => s.id));
    expect(out.match(/<tr class="break-inside-avoid">/g)).toHaveLength(15);
    expect(out).toContain("ታኅሣሥ 13, 2019 ዓ.ም. (22/12/2026)");
    expect(out).toMatchSnapshot();
  });

  it("prints only the manifest or only the covers when asked", () => {
    const manifest = html({ parts: "manifest", students: STUDENTS.slice(0, 2) });
    expect(manifest).toContain("exam-manifest");
    expect(manifest).not.toContain("exam-cover");
    const covers = html({ parts: "covers", students: STUDENTS.slice(0, 2) });
    expect(covers).not.toContain("exam-manifest");
    expect(covers.match(/<section class="exam-cover/g)).toHaveLength(2);
    expect(covers).toMatchSnapshot();
  });

  it("renders nothing for a batch without students", () => {
    expect(html({ students: [] })).toBe("");
  });

  it.each(["am", "om", "en"])("passes the axe checks in %s", async (lang) => {
    expect(await axeViolations(html({ lang, students: STUDENTS.slice(0, 3) }), lang)).toEqual([]);
  });
});
