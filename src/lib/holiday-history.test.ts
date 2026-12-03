import { describe, expect, it } from "vitest";
import { holidayHistoryRows } from "./holiday-history";

const para = { en: "Paracetamol 500mg", am: "ፓራሲታሞል 500mg", om: null };

describe("holidayHistoryRows", () => {
  it("sums quantity per medicine and names it in the owner's language", () => {
    const lines = [
      { itemId: "a", qty: 3, names: para, unit: "strip" },
      { itemId: "a", qty: 2, names: para, unit: "strip" },
      { itemId: "b", qty: 1.5, names: { en: "Cough syrup", am: null, om: "Qoricha qufaa" }, unit: "bottle" },
    ];
    expect(holidayHistoryRows(lines, "am")).toEqual([
      { name: "ፓራሲታሞል 500mg", qty: 5, unit: "strip" },
      { name: "Cough syrup", qty: 1.5, unit: "bottle" },
    ]);
    expect(holidayHistoryRows(lines, "om").map((r) => r.name)).toEqual(["Paracetamol 500mg", "Qoricha qufaa"]);
  });
  it("drops returns, broken quantities and nameless items", () => {
    expect(
      holidayHistoryRows(
        [
          { itemId: "a", qty: -1, names: para, unit: null },
          { itemId: "b", qty: Number.NaN, names: para, unit: null },
          { itemId: "c", qty: 1, names: { en: " ", am: null, om: null }, unit: null },
          { itemId: "", qty: 1, names: para, unit: null },
        ],
        "en",
      ),
    ).toEqual([]);
  });
});
