import { describe, expect, it } from "vitest";
import { itemByCode, matchLabelItems, perUnitText, shelfLabels, splitPriced, type LabelItem } from "./shelf-labels";

const items: LabelItem[] = [
  { itemId: "p", names: { en: "Paracetamol 500mg", am: "ፓራሲታሞል 500", om: null }, sku: "PCM500", unit: "strip", price: 25 },
  { itemId: "a", names: { en: "Amoxicillin 500mg", am: null, om: "Amoksasiliin" }, sku: null, unit: "tablet", price: 3.5 },
  { itemId: "o", names: { en: "ORS", am: "ኦአርኤስ", om: "ORS" }, sku: " ", unit: "sachet", price: 0 },
];

describe("splitPriced", () => {
  it("leaves out medicines without a price and counts them", () => {
    const { priced, unpriced } = splitPriced(items);
    expect(priced.map((i) => i.itemId)).toEqual(["p", "a"]);
    expect(unpriced).toBe(1);
  });
});

describe("matchLabelItems", () => {
  it("matches any language or the code, ignoring case", () => {
    expect(matchLabelItems(items, "amox").map((i) => i.itemId)).toEqual(["a"]);
    expect(matchLabelItems(items, "ፓራ").map((i) => i.itemId)).toEqual(["p"]);
    expect(matchLabelItems(items, "pcm5").map((i) => i.itemId)).toEqual(["p"]);
    expect(matchLabelItems(items, "amoksa").map((i) => i.itemId)).toEqual(["a"]);
  });
  it("returns everything for empty text", () => {
    expect(matchLabelItems(items, "  ")).toHaveLength(3);
  });
});

describe("itemByCode", () => {
  it("finds a scanned code, not a part of one, and nothing for an empty or shared code", () => {
    expect(itemByCode(items, " pcm500 ")?.itemId).toBe("p");
    expect([itemByCode(items, "PCM5"), itemByCode(items, " "), itemByCode([...items, { ...items[1], sku: "PCM500" }], "PCM500")]).toEqual([null, null, null]);
  });
});

describe("shelfLabels", () => {
  it("labels only picked, priced items, sorted by name", () => {
    const labels = shelfLabels(items, new Set(["p", "a", "o"]), "en");
    expect(labels.map((l) => l.itemId)).toEqual(["a", "p"]);
    expect(labels[0]).toEqual({ itemId: "a", name: "Amoxicillin 500mg", englishName: null, perUnit: "per tablet", price: "3.50 ETB", sku: null });
  });

  it("uses the label language with the English name under it, and falls back to English", () => {
    const am = shelfLabels(items, new Set(["p", "a"]), "am");
    const p = am.find((l) => l.itemId === "p")!;
    expect(p).toMatchObject({ name: "ፓራሲታሞል 500", englishName: "Paracetamol 500mg", perUnit: "ለአንድ ስትሪፕ", price: "ብር 25.00", sku: "PCM500" });
    const a = am.find((l) => l.itemId === "a")!;
    expect(a).toMatchObject({ name: "Amoxicillin 500mg", englishName: null });
  });

  it("returns nothing when nothing is picked", () => {
    expect(shelfLabels(items, new Set(), "om")).toEqual([]);
  });
});

describe("perUnitText", () => {
  it.each([
    ["strip", "en", "per strip"],
    ["strip", "am", "ለአንድ ስትሪፕ"],
    ["bottle", "om", "qaruuraa tokkoof"],
    ["vial", "en", "per vial"],
  ] as const)("%s in %s", (unit, lang, text) => expect(perUnitText(unit, lang)).toBe(text));
});
