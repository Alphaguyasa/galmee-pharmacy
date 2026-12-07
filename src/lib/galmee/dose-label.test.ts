import { describe, expect, it } from "vitest";
import { checkDoseLabel, doseLabelModel, doseSentence, doseUnitWord, type DoseLabelData } from "./dose-label";

const base: DoseLabelData = {
  tenantName: "Abebe Pharmacy",
  patient: "Abebe K.",
  drug: "Amoxicillin 500 mg",
  qty: 1,
  unit: "tablet",
  timesPerDay: 3,
  food: "after",
  days: 5,
  lang: "am",
  ethDate: "28 ኅዳር 2019",
};

describe("doseSentence", () => {
  it("Amharic: the reviewed sentence, exactly", () => {
    expect(doseSentence(base, "am")).toBe("1 እንክብል በቀን 3 ጊዜ ከምግብ በኋላ ለ 5 ቀን");
  });
  it("Amharic without food words or days has no double spaces", () => {
    expect(doseSentence({ qty: 2, unit: "puff", timesPerDay: 2, food: "any", days: null }, "am")).toBe("2 እስትንፋስ በቀን 2 ጊዜ");
  });
  it("English: plurals and once / twice", () => {
    expect(doseSentence(base, "en")).toBe("1 tablet 3 times a day after food for 5 days");
    expect(doseSentence({ qty: 2, unit: "capsule", timesPerDay: 1, food: "empty_stomach", days: 1 }, "en")).toBe(
      "2 capsules once a day on an empty stomach for 1 day",
    );
    expect(doseSentence({ qty: 5, unit: "ml", timesPerDay: 2 }, "en")).toBe("5 ml twice a day");
  });
  it("Afaan Oromo: same shape as the spec", () => {
    expect(doseSentence(base, "om")).toBe("1 kiniinii guyyaatti si'a 3 nyaata booda guyyoota 5");
    expect(doseSentence({ qty: 2, unit: "drop", timesPerDay: 3 }, "om")).toBe("2 copha guyyaatti si'a 3");
  });
  it("half doses print as 0.5, never in local digits", () => {
    expect(doseSentence({ qty: 0.5, unit: "tablet", timesPerDay: 2, food: "with" }, "am")).toBe("0.5 እንክብል በቀን 2 ጊዜ ከምግብ ጋር");
  });
  it("an unknown language falls back to English", () => {
    expect(doseSentence(base, "fr")).toBe("1 tablet 3 times a day after food for 5 days");
  });
});

describe("doseUnitWord", () => {
  it("singular and plural", () => {
    expect(doseUnitWord("drop", "en", 1)).toBe("drop");
    expect(doseUnitWord("drop", "en")).toBe("drops");
    expect(doseUnitWord("sachet", "am")).toBe("ከረጢት");
  });
});

describe("doseLabelModel", () => {
  it("puts tenant, sentence, patient, medicine and the Ethiopian date with the brand", () => {
    expect(doseLabelModel({ ...base, note: "  with water " })).toEqual({
      lang: "am",
      tenant: "Abebe Pharmacy",
      sentence: "1 እንክብል በቀን 3 ጊዜ ከምግብ በኋላ ለ 5 ቀን",
      note: "with water",
      rows: [
        { label: "ታካሚ", value: "Abebe K." },
        { label: "መድኃኒት", value: "Amoxicillin 500 mg" },
      ],
      footer: "28 ኅዳር 2019 · ገልሜ",
    });
  });
  it("blank note prints nothing; Oromo labels; unknown language prints English", () => {
    expect(doseLabelModel({ ...base, note: "   " }).note).toBeNull();
    expect(doseLabelModel({ ...base, lang: "om" }).rows[0].label).toBe("Dhukkubsataa");
    const fr = doseLabelModel({ ...base, lang: "fr" as never });
    expect(fr.lang).toBe("en");
    expect(fr.footer.endsWith("· Galmee")).toBe(true);
  });
});

describe("checkDoseLabel", () => {
  const ok = { patient: "Abebe", qty: 1, unit: "tablet", timesPerDay: 3, food: "after", days: 5, note: null, lang: "am" };
  it("accepts a good label and an open-ended one", () => {
    expect(checkDoseLabel(ok)).toBeNull();
    expect(checkDoseLabel({ ...ok, days: null, food: null })).toBeNull();
  });
  it("names the same fields as the server errors", () => {
    expect(checkDoseLabel({ ...ok, patient: "  " })).toBe("patient");
    expect(checkDoseLabel({ ...ok, patient: "x".repeat(61) })).toBe("patient");
    expect(checkDoseLabel({ ...ok, qty: 0 })).toBe("qty");
    expect(checkDoseLabel({ ...ok, qty: 21 })).toBe("qty");
    expect(checkDoseLabel({ ...ok, qty: Number.NaN })).toBe("qty");
    expect(checkDoseLabel({ ...ok, unit: "pill" })).toBe("unit");
    expect(checkDoseLabel({ ...ok, timesPerDay: 7 })).toBe("times");
    expect(checkDoseLabel({ ...ok, timesPerDay: 1.5 })).toBe("times");
    expect(checkDoseLabel({ ...ok, food: "night" })).toBe("food");
    expect(checkDoseLabel({ ...ok, days: 0 })).toBe("days");
    expect(checkDoseLabel({ ...ok, days: 91 })).toBe("days");
    expect(checkDoseLabel({ ...ok, note: "n".repeat(121) })).toBe("note");
    expect(checkDoseLabel({ ...ok, lang: "fr" })).toBe("lang");
  });
});
