import { describe, expect, it } from "vitest";
import { bySupplier, exchangeMessage, splitByDate, valueOf, type DatedBatch } from "./expired-stock";

const A = { id: "s1", name: "Adama Medical", phone: "0911400001" };
const B = { id: "s2", name: "Bishoftu Pharma", phone: null };
const batch = (id: string, expiryDate: string, over: Partial<DatedBatch> = {}): DatedBatch => ({ id, qty: 10, cost: 2, expiryDate, supplier: A, ...over });

describe("expired and soon-expiring batches", () => {
  it("a box is good through its last day and out the day after", () => {
    const r = splitByDate(
      [batch("late", "2027-03-01"), batch("today", "2026-12-23"), batch("gone", "2026-12-22"), batch("old", "2026-01-01"), batch("sold", "2026-01-01", { qty: 0 }), batch("far", "2027-03-24")],
      "2026-12-23",
      "2027-03-23",
    );
    expect(r.expired.map((b) => b.id)).toEqual(["old", "gone"]);
    expect(r.soon.map((b) => b.id)).toEqual(["today", "late"]);
  });

  it("groups by supplier, most money first, unknown last", () => {
    const g = bySupplier([
      batch("1", "2027-01-01", { supplier: null, cost: 100 }),
      batch("2", "2027-01-01"),
      batch("3", "2027-01-02", { supplier: B, cost: 9 }),
      batch("4", "2027-01-03"),
    ]);
    expect(g.map((x) => [x.supplier?.name ?? null, x.value, x.batches.length])).toEqual([["Bishoftu Pharma", 90, 1], ["Adama Medical", 40, 2], [null, 1000, 1]]);
  });

  it("adds up what was paid, to the santim", () => {
    expect(valueOf([{ qty: 3, cost: 0.1 }, { qty: 1, cost: 0.2 }])).toBe(0.5);
    expect(valueOf([])).toBe(0);
  });

  it("writes the question to the supplier in the language chosen", () => {
    const lines = [{ name: "ORS", qty: 12, unit: "sachets", batchNo: "OR-1", expiry: "Yekatit 3, 2019 E.C." }, { name: "Gauze", qty: 2.5, unit: "rolls", batchNo: null, expiry: "Yekatit 4, 2019 E.C." }];
    expect(exchangeMessage({ lang: "en", pharmacyName: "Demo Pharmacy ", supplierName: "Adama Medical", lines })).toBe(
      "Adama Medical\nThese medicines will expire soon. Can they be exchanged or returned? (Demo Pharmacy)\n\n1. ORS — 12 sachets, Batch OR-1, Expires Yekatit 3, 2019 E.C.\n2. Gauze — 2.5 rolls, Expires Yekatit 4, 2019 E.C.\n\nThank you.",
    );
    for (const lang of ["am", "om"] as const) expect(exchangeMessage({ lang, pharmacyName: "P", supplierName: "S", lines })).toContain("ORS — 12 sachets");
  });
});
