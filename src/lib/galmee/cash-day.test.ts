import { describe, expect, it } from "vitest";
import { cashDay, cashDayStrings } from "./cash-day";

const day = cashDay([
  { userId: "a", amount: 200.1, method: "cash", current: true },
  { userId: "a", amount: 900, method: "telebirr", current: true },
  { userId: "b", amount: 100.2, method: "cash", current: false },
  { userId: null, amount: 50, method: "bank", current: true },
]);

describe("cashDay", () => {
  it("separates today's money from old balances paid back", () => {
    expect(day).toMatchObject({ count: 4, current: 1150.1, repaid: 100.2, total: 1250.3, cash: 300.3 });
  });
  it("puts cash first and the other methods by amount", () => {
    expect(day.methods.map((m) => [m.key, m.total])).toEqual([["cash", 300.3], ["telebirr", 900], ["bank", 50]]);
  });
  it("says how much cash each person holds, payments without a name included", () => {
    expect(day.people.map((p) => [p.key, p.cash, p.total])).toEqual([["a", 200.1, 1100.1], ["b", 100.2, 100.2], ["", 0, 50]]);
  });
  it("matches its totals", () => {
    for (const list of [day.methods, day.people]) expect(list.reduce((s, l) => s + l.total, 0)).toBeCloseTo(day.total, 2);
  });
});

describe("cashDayStrings", () => {
  it("has every line in the three languages and English for anything else", () => {
    const keys = Object.keys(cashDayStrings("en")).sort();
    for (const lang of ["am", "om"]) expect(Object.keys(cashDayStrings(lang)).sort()).toEqual(keys);
    expect(cashDayStrings("fr")).toBe(cashDayStrings("en"));
  });
});
