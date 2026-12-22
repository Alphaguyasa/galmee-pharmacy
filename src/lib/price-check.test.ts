import { describe, expect, it } from "vitest";
import { findPriceProblems, pricesAfterDelivery, suggestPrice, usualMarkup } from "./price-check";

const item = (id: string, price: number, cost: number) => ({ id, price, cost });
const healthy = [item("a", 12, 10), item("b", 12.5, 10), item("c", 26, 20), item("d", 25, 20), item("e", 150, 100)];

describe("usualMarkup", () => {
  it("is the middle markup, so one odd price does not move it", () => {
    expect(usualMarkup(healthy)).toBeCloseTo(0.25);
    expect(usualMarkup([...healthy, item("x", 11, 10)])).toBeCloseTo(0.25);
  });
  it("needs five priced medicines, and ignores losses and unknown costs", () => {
    expect(usualMarkup(healthy.slice(0, 4))).toBeNull();
    expect(usualMarkup([...healthy.slice(0, 4), item("x", 5, 10), item("y", 9, 0)])).toBeNull();
  });
});

describe("suggestPrice", () => {
  it("rounds up to 50 cents under 20 birr and to whole birr above", () => {
    expect(suggestPrice(10, 0.25)).toBe(12.5);
    expect(suggestPrice(9.7, 0.25)).toBe(12.5);
    expect(suggestPrice(90, 0.25)).toBe(113);
  });
  it("suggests nothing without a usual markup or a cost", () => {
    expect(suggestPrice(10, null)).toBeNull();
    expect(suggestPrice(0, 0.25)).toBeNull();
  });
});

describe("findPriceProblems", () => {
  it("lists no price, then losses, then thin margins, worst first; healthy prices stay out", () => {
    const { problems } = findPriceProblems([...healthy, item("thin", 10.5, 10), item("loss", 9, 10), item("worse", 5, 10), item("free", 0, 10)]);
    expect(problems.map((p) => [p.id, p.state])).toEqual([["free", "none"], ["worse", "loss"], ["loss", "loss"], ["thin", "thin"]]);
    expect(problems[2]).toMatchObject({ earned: -1, suggested: 12.5 });
  });
  it("an unknown cost is not a problem by itself", () => {
    expect(findPriceProblems([item("a", 10, 0)]).problems).toEqual([]);
  });
});

describe("pricesAfterDelivery", () => {
  it("judges each medicine once, by the dearest line, and is silent when prices still fit", () => {
    expect(pricesAfterDelivery([item("a", 12, 8), item("a", 12, 13), item("b", 20, 10)], 0.25).map((p) => [p.id, p.state, p.cost, p.suggested])).toEqual([["a", "loss", 13, 16.5]]);
    expect(pricesAfterDelivery([item("b", 20, 10)], null)).toEqual([]);
  });
});
