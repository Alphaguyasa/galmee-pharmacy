import { describe, expect, it } from "vitest";
import { applyRegimen, defaultDoseUnit, initialDoseForm, sameRegimen } from "./dose-label-form";

describe("defaultDoseUnit", () => {
  it.each([
    ["tablet", "tablet"],
    ["strip", "tablet"],
    ["pack", "tablet"],
    ["sachet", "sachet"],
    ["bottle", "ml"],
    ["inhaler", "puff"],
    ["tube", "application"],
    ["something", "tablet"],
  ] as const)("%s -> %s", (unit, dose) => expect(defaultDoseUnit(unit)).toBe(dose));
});

describe("initialDoseForm", () => {
  it("starts a new label from the customer and a common regimen", () => {
    expect(initialDoseForm({ saved: null, customerName: " Almaz ", itemUnit: "bottle", lang: "om" })).toEqual({
      patient: "Almaz",
      qty: 1,
      unit: "ml",
      timesPerDay: 3,
      food: "after",
      days: 5,
      note: "",
      lang: "om",
    });
  });

  it("starts empty for a walk-in customer", () => {
    expect(initialDoseForm({ saved: null, customerName: null, itemUnit: "strip", lang: "am" }).patient).toBe("");
  });

  it("opens a saved label exactly as saved", () => {
    const saved = { patient: "Kebede", qty: 0.5, unit: "tablet" as const, timesPerDay: 2, food: "before" as const, days: null, note: null, lang: "en" as const };
    expect(initialDoseForm({ saved, customerName: "Other", itemUnit: "strip", lang: "am" })).toEqual({ ...saved, note: "" });
  });
});

describe("applyRegimen", () => {
  it("fills the five dose fields and keeps patient, note and language", () => {
    const form = initialDoseForm({ saved: null, customerName: "Almaz", itemUnit: "strip", lang: "am" });
    const next = applyRegimen({ ...form, note: "shake well" }, { qty: 2, unit: "capsule", timesPerDay: 2, food: "with", days: 7 });
    expect(next).toEqual({ patient: "Almaz", qty: 2, unit: "capsule", timesPerDay: 2, food: "with", days: 7, note: "shake well", lang: "am" });
    expect(sameRegimen(next, { qty: 2, unit: "capsule", timesPerDay: 2, food: "with", days: 7 })).toBe(true);
    expect(sameRegimen(next, { qty: 2, unit: "capsule", timesPerDay: 2, food: "with", days: null })).toBe(false);
  });
});
