import { describe, expect, it } from "vitest";
import { EXTRACT_SCHEMA, MAX_ROWS_PER_PAGE, parseAmount, parseExtraction, parsePhone } from "./notebook-extract";

const row = (name: string, amount: string, extra: Record<string, unknown> = {}) => ({ name, amount, phone: null, date: null, confidence: 0.9, ...extra });
const page = (rows: unknown[]) => JSON.stringify({ rows });

describe("parseAmount", () => {
  it("reads birr into santim", () => {
    expect(parseAmount("1,250.50 ብር", "customer_balances")).toBe(125050);
    expect(parseAmount("1250", "customer_balances")).toBe(125000);
    expect(parseAmount("1.250", "customer_balances")).toBe(125000);
    expect(parseAmount("85.5", "customer_balances")).toBe(8550);
    expect(parseAmount("300 birr", "customer_balances")).toBe(30000);
    expect(parseAmount("٤٥٠", "customer_balances")).toBe(45000);
    expect(parseAmount("፭", "customer_balances")).toBe(500);
  });
  it("refuses unclear or impossible amounts", () => {
    expect(parseAmount("12 50", "customer_balances")).toBeNull();
    expect(parseAmount("abc", "customer_balances")).toBeNull();
    expect(parseAmount("0", "customer_balances")).toBeNull();
    expect(parseAmount("-50", "customer_balances")).toBeNull();
    expect(parseAmount("12,34,5", "customer_balances")).toBeNull();
    expect(parseAmount("99999999999", "customer_balances")).toBeNull();
    expect(parseAmount("", "customer_balances")).toBeNull();
  });
  it("counts stock in whole units only", () => {
    expect(parseAmount("24", "stock_count")).toBe(24);
    expect(parseAmount("0", "stock_count")).toBe(0);
    expect(parseAmount("2.5", "stock_count")).toBeNull();
    expect(parseAmount("1,200", "stock_count")).toBe(1200);
  });
});

describe("parsePhone", () => {
  it("normalises Ethiopian mobiles", () => {
    expect(parsePhone("0911 23 45 67")).toEqual({ phone: "251911234567", unreadable: false });
    expect(parsePhone("+251-711-234567")).toEqual({ phone: "251711234567", unreadable: false });
    expect(parsePhone(null)).toEqual({ phone: null, unreadable: false });
  });
  it("flags anything else", () => {
    expect(parsePhone("0911 23")).toEqual({ phone: null, unreadable: true });
    expect(parsePhone("0111234567")).toEqual({ phone: null, unreadable: true });
  });
});

describe("parseExtraction", () => {
  it("cleans rows and marks the ones to look at", () => {
    const r = parseExtraction(
      page([
        row("አበበ ከበደ", "1,250"),
        row("  Chaltu  <b>", "300", { phone: "0911234567", date: "12/3" }),
        row("ሙሉ", "?", { confidence: 0.4 }),
        row("", ""),
        row("አበበ ከበደ", "50"),
      ]),
      "customer_balances",
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows.map((x) => [x.line, x.name, x.value])).toEqual([
      [1, "አበበ ከበደ", 125000],
      [2, "Chaltu b", 30000],
      [3, "ሙሉ", null],
      [4, "አበበ ከበደ", 5000],
    ]);
    expect(r.rows[1]).toMatchObject({ phone: "251911234567", dateText: "12/3", flags: [] });
    expect(r.rows[2].flags).toEqual(["low_confidence", "amount_unreadable"]);
    expect(r.rows[0].flags).toEqual(["duplicate_name"]);
    expect(r.rows[3].flags).toEqual(["duplicate_name"]);
    expect(r.needsReview).toBe(3);
  });
  it("refuses answers outside the schema", () => {
    expect(parseExtraction("not json", "stock_count")).toEqual({ ok: false, reason: "not_json" });
    expect(parseExtraction("[]", "stock_count")).toEqual({ ok: false, reason: "wrong_shape" });
    expect(parseExtraction(page([{ name: 5, amount: "1" }]), "stock_count")).toEqual({ ok: false, reason: "wrong_shape" });
    expect(parseExtraction(page([]), "stock_count")).toEqual({ ok: false, reason: "empty_page" });
    expect(parseExtraction(page(Array.from({ length: MAX_ROWS_PER_PAGE + 1 }, () => row("x", "1"))), "stock_count")).toEqual({ ok: false, reason: "too_many_rows" });
  });
  it("treats a missing or odd confidence as zero", () => {
    const r = parseExtraction(page([{ name: "x", amount: "3", confidence: "high" }]), "stock_count");
    expect(r.ok && r.rows[0].flags).toEqual(["low_confidence"]);
  });
  it("keeps the schema strict", () => {
    expect(EXTRACT_SCHEMA.additionalProperties).toBe(false);
    expect(EXTRACT_SCHEMA.properties.rows.items.additionalProperties).toBe(false);
    expect(EXTRACT_SCHEMA.properties.rows.maxItems).toBe(MAX_ROWS_PER_PAGE);
  });
});
