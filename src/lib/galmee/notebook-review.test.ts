import { describe, expect, it } from "vitest";
import { parseExtraction } from "./notebook-extract";
import { confirmRows, editRow, markChecked, reviewStrings, reviewSummary, setIncluded, startReview } from "./notebook-review";

function readPage() {
  const r = parseExtraction(
    JSON.stringify({
      rows: [
        { name: "አበበ", amount: "1,250", phone: "0911234567", date: null, confidence: 0.95 },
        { name: "ሙሉ", amount: "?", phone: null, date: null, confidence: 0.9 },
        { name: "ጫልቱ", amount: "300", phone: null, date: null, confidence: 0.4 },
        { name: "አበበ", amount: "50", phone: "0911", date: null, confidence: 0.9 },
      ],
    }),
    "customer_balances",
  );
  if (!r.ok) throw new Error("fixture");
  return startReview(r.rows, "customer_balances");
}

describe("notebook review", () => {
  it("starts with every line in and shows what blocks confirm", () => {
    const rows = readPage();
    expect(rows.map((r) => r.valueText)).toEqual(["1250", "", "300", "50"]);
    expect(rows[0].phoneText).toBe("+251911234567");
    expect(reviewSummary(rows)).toEqual({ included: 4, total: 160000, blocking: 2, toLook: 3, canConfirm: false });
    expect(() => confirmRows(rows)).toThrow("review_not_finished");
  });
  it("fixing, leaving out and checking lines unlocks confirm", () => {
    let rows = readPage();
    rows = editRow(rows, 2, { valueText: "75.50" }, "customer_balances");
    expect(rows[1]).toMatchObject({ value: 7550, flags: [], checked: true });
    rows = setIncluded(rows, 4, false); // second አበበ is the same customer: left out
    expect(rows[0].flags).toEqual([]); // no longer a duplicate
    expect(reviewSummary(rows)).toMatchObject({ blocking: 0, toLook: 1, canConfirm: false });
    rows = markChecked(rows, 3);
    const s = reviewSummary(rows);
    expect(s).toEqual({ included: 3, total: 125000 + 7550 + 30000, blocking: 0, toLook: 0, canConfirm: true });
    expect(confirmRows(rows)).toEqual([
      { line: 1, name: "አበበ", value: 125000, phone: "251911234567" },
      { line: 2, name: "ሙሉ", value: 7550, phone: null },
      { line: 3, name: "ጫልቱ", value: 30000, phone: null },
    ]);
  });
  it("re-checks an edited line", () => {
    let rows = readPage();
    rows = editRow(rows, 1, { name: "  ", phoneText: "12" }, "customer_balances");
    expect(rows[0].flags).toEqual(["name_missing", "phone_unreadable"]);
    rows = editRow(rows, 1, { name: "Abebe", phoneText: "" }, "customer_balances");
    expect(rows[0]).toMatchObject({ name: "Abebe", phone: null, flags: [] });
    expect(rows[3].flags).toContain("phone_unreadable");
  });
  it("counts stock in units", () => {
    const r = parseExtraction(JSON.stringify({ rows: [{ name: "Paracetamol", amount: "24", phone: null, date: null, confidence: 1 }] }), "stock_count");
    if (!r.ok) throw new Error("fixture");
    const rows = startReview(r.rows, "stock_count");
    expect(rows[0].valueText).toBe("24");
    expect(reviewSummary(rows)).toMatchObject({ total: 24, canConfirm: true });
  });
  it("leaving everything out cannot be confirmed", () => {
    let rows = readPage();
    for (const l of [1, 2, 3, 4]) rows = setIncluded(rows, l, false);
    expect(reviewSummary(rows).canConfirm).toBe(false);
  });
  it("has every string in am, om and en", () => {
    for (const l of ["en", "am", "om"]) {
      const s = reviewStrings(l);
      expect(Object.keys(s.flags).sort()).toEqual(["amount_unreadable", "duplicate_name", "low_confidence", "name_missing", "phone_unreadable"]);
      expect(s.confirm(3)).toContain("3");
    }
    expect(reviewStrings("en").confirm(1)).toBe("Confirm 1 line");
  });
});
