import { describe, expect, it } from "vitest";
import { levelAdvice, roundLevel, sortAdvice } from "./reorder-levels";

const TODAY = "2026-12-23";
/** `perSale` sold on each of the last `n` even days. */
const sold = (n: number, perSale: number) =>
  new Map(Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2026, 11, 23 - i * 2)).toISOString().slice(0, 10), perSale]));
const item = (level: number, s: Map<string, number>, sinceDay = "2026-01-01") => ({ level, sold: s, sinceDay });

describe("when a medicine counts as low", () => {
  it("works the level out from eight weeks of sales", () => {
    // 28 sales of 6 in 56 days = 3 a day
    expect(levelAdvice(item(0, sold(28, 6)), 14, TODAY)).toEqual({ kind: "none", suggested: 45, perWeek: 21 });
    expect(levelAdvice(item(0, sold(28, 6)), 7, TODAY)?.suggested).toBe(25);
    expect(levelAdvice(item(0, sold(28, 6)), 30, TODAY)?.suggested).toBe(90);
  });

  it("leaves a level that fits alone, and names one that is far off", () => {
    expect(levelAdvice(item(40, sold(28, 6)), 14, TODAY)).toBeNull();
    expect(levelAdvice(item(23, sold(28, 6)), 14, TODAY)).toBeNull();
    expect(levelAdvice(item(10, sold(28, 6)), 14, TODAY)?.kind).toBe("low");
    expect(levelAdvice(item(200, sold(28, 6)), 14, TODAY)?.kind).toBe("high");
    // 1 a week: a level of 5 is not worth a word
    expect(levelAdvice(item(5, sold(8, 1)), 7, TODAY)).toBeNull();
  });

  it("judges a new medicine over the time it was on the list, at least two weeks", () => {
    // 10 sales of 7 = 70: over 20 days 3.5 a day, over a list of 3 days counted as 14
    expect(levelAdvice(item(0, sold(10, 7), "2026-12-04"), 14, TODAY)?.perWeek).toBe(24.5);
    expect(levelAdvice(item(0, sold(3, 7), "2026-12-21"), 14, TODAY)?.perWeek).toBe(10.5);
  });

  it("says nothing from one or two sales", () => {
    expect(levelAdvice(item(0, sold(2, 50)), 14, TODAY)).toBeNull();
    expect(levelAdvice(item(0, new Map([["2026-12-01", 0], ["2026-12-02", 0], ["2026-12-03", 0]])), 14, TODAY)).toBeNull();
  });

  it("rounds like a person", () => {
    expect([0, 0.2, 7, 19.1, 23, 99, 143].map(roundLevel)).toEqual([0, 1, 7, 20, 25, 100, 150]);
  });

  it("puts those without a level first, then by money", () => {
    const row = (id: string, kind: "none" | "low" | "high", perWeek: number, price: number) => ({ id, price, advice: { kind, suggested: 1, perWeek } });
    expect(sortAdvice([row("h", "high", 99, 99), row("a", "none", 1, 5), row("l", "low", 9, 9), row("b", "none", 10, 1)]).map((r) => r.id)).toEqual(["b", "a", "l", "h"]);
  });
});
