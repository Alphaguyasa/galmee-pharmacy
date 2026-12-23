import { describe, expect, it } from "vitest";
import { adjustProblem, describeMovement, margin, parseQty, priceChanges } from "./medicine";

describe("margin", () => {
  it("works in cents, so 0.1 + 0.2 style errors never show", () => {
    expect(margin(2.3, 2)).toEqual({ earned: 0.3, percent: 15, state: "ok" });
  });
  it("calls selling below cost a loss and under 10% thin", () => {
    expect(margin(9.99, 10)?.state).toBe("loss");
    expect(margin(10, 10)).toEqual({ earned: 0, percent: 0, state: "thin" });
    expect(margin(10.99, 10)?.state).toBe("thin");
    expect(margin(11, 10)?.state).toBe("ok");
  });
  it("says nothing when the cost is unknown", () => {
    expect(margin(10, 0)).toBeNull();
    expect(margin(Number.NaN, 5)).toBeNull();
  });
});

describe("adjustProblem", () => {
  it("lets a count go both ways and refuses no change", () => {
    expect(adjustProblem({ from: 10, to: 12, reason: "count" })).toBeNull();
    expect(adjustProblem({ from: 10, to: 8, reason: "count" })).toBeNull();
    expect(adjustProblem({ from: 10, to: 10, reason: "count" })).toBe("same");
  });
  it("damaged, lost and returned only take stock away", () => {
    expect(adjustProblem({ from: 10, to: 11, reason: "damaged" })).toBe("onlyLess");
    expect(adjustProblem({ from: 10, to: 0, reason: "returned" })).toBeNull();
  });
});

describe("parseQty", () => {
  it("reads whole and half quantities with a dot or a comma", () => {
    expect(parseQty(" 12 ")).toBe(12);
    expect(parseQty("7,5")).toBe(7.5);
    expect(parseQty("1,250")).toBe(1250);
    expect(parseQty("0")).toBe(0);
  });
  it("refuses blanks, signs, words and too many decimals", () => {
    for (const bad of ["", "-1", "ten", "1.2345", "1e3", "12345678"]) expect(parseQty(bad)).toBeNull();
  });
});

describe("describeMovement", () => {
  it("signs sales as going out and keeps the sign of corrections", () => {
    expect(describeMovement({ type: "in", qty: 50, reason: null })).toEqual({ kind: "received", change: 50 });
    expect(describeMovement({ type: "out", qty: 3, reason: "sale" })).toEqual({ kind: "sold", change: -3 });
    expect(describeMovement({ type: "adjust", qty: -4, reason: "expired" })).toEqual({ kind: "expired", change: -4 });
    expect(describeMovement({ type: "adjust", qty: 2, reason: "count" })).toEqual({ kind: "count", change: 2 });
    expect(describeMovement({ type: "adjust", qty: -1, reason: "typed by hand" })).toEqual({ kind: "other", change: -1 });
  });
});

describe("priceChanges", () => {
  const row = (before: unknown, after: unknown) => ({ created_at: "2026-12-01T08:00:00Z", user_id: "u", before, after });
  it("keeps only rows where the selling price moved", () => {
    expect(
      priceChanges([
        row({ price: 10, name_en: "A" }, { price: 10, name_en: "B" }),
        row({ price: "10.00" }, { price: 10 }),
        row({ price: 10 }, { price: 12.5 }),
        row(null, { price: 10 }),
      ]),
    ).toEqual([{ at: "2026-12-01T08:00:00Z", userId: "u", from: 10, to: 12.5 }]);
  });
});
