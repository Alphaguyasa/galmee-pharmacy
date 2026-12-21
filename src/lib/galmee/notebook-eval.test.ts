import { describe, expect, it } from "vitest";
import { parseExtraction, type ExtractedRow } from "./notebook-extract";
import {
  alignRows,
  formatReport,
  gateVerdict,
  nameSimilarity,
  normalizeName,
  parseEvalPage,
  scorePage,
  scoreSet,
  share,
  type EvalPage,
} from "./notebook-eval";

// Made-up lines for testing the scorer only; a real test set lives outside the repo.
const page: EvalPage = {
  id: "p1",
  kind: "customer_balances",
  photo: "p1.jpg",
  rows: [
    { name: "አበበ ከበደ", value: 125000, phone: "0911223344" },
    { name: "Tolosa Gemechu", value: 30000 },
    { name: "ሰናይት", value: 4550 },
    { name: "Hirut Alemu", value: 99900, phone: "+251 922 334455" },
  ],
};

function reading(rows: { name: string; amount: string; phone?: string | null }[]): ExtractedRow[] {
  const r = parseExtraction(
    JSON.stringify({ rows: rows.map((x) => ({ name: x.name, amount: x.amount, phone: x.phone ?? null, date: null, confidence: 0.9 })) }),
    "customer_balances",
  );
  if (!r.ok) throw new Error(r.reason);
  return r.rows;
}

describe("names", () => {
  it("ignores case, spacing and punctuation but not letters", () => {
    expect(normalizeName("  Tolosa,  GEMECHU. ")).toBe("tolosa gemechu");
    expect(nameSimilarity("አበበ ከበደ", "አበበ  ከበደ")).toBe(1);
    expect(nameSimilarity("አበበ ከበደ", "አበባ ከበደ")).toBeCloseTo(1 - 1 / 7);
    expect(nameSimilarity("", "x")).toBe(0);
  });
});

describe("alignRows", () => {
  it("keeps page order when the reading skips a line and invents one", () => {
    const read = reading([
      { name: "አበበ ከበደ", amount: "1,250" },
      { name: "ሰናይት", amount: "45.50" },
      { name: "Page total", amount: "3000" },
      { name: "Hirut Alemu", amount: "999" },
    ]);
    expect(alignRows(page.rows, read)).toEqual([0, -1, 1, 3]);
  });

  it("matches a misspelt name when the amount agrees, not when both differ", () => {
    const read = reading([{ name: "Tolasa Gamachu", amount: "300" }]);
    expect(alignRows([page.rows[1]], read)).toEqual([0]);
    const wrong = reading([{ name: "Kebede", amount: "12" }]);
    expect(alignRows([page.rows[1]], wrong)).toEqual([-1]);
  });
});

describe("scorePage", () => {
  it("counts each field on its own", () => {
    const read = reading([
      { name: "አበበ ከበደ", amount: "1,250 ብር", phone: "0911 22 33 44" },
      { name: "Tolosa Gemechu", amount: "3000" }, // amount misread (300)
      { name: "ሰናይት", amount: "45.50" },
      { name: "Hirut Alemu", amount: "999", phone: "0922334466" }, // phone misread
      { name: "Abdi", amount: "50" }, // not on the page
    ]);
    const s = scorePage(page, read);
    expect(s.rows).toEqual({ right: 4, of: 4 });
    expect(s.amount).toEqual({ right: 3, of: 4 });
    expect(s.wrongAmountLines).toEqual([2]);
    expect(s.name).toEqual({ right: 4, of: 4 });
    expect(s.phone).toEqual({ right: 1, of: 2 });
    expect(s.invented).toBe(1);
    expect(s.missedLines).toEqual([]);
  });

  it("a failed reading misses every line", () => {
    const s = scorePage(page, { failure: "not_json" });
    expect(s.read).toBe(false);
    expect(s.rows).toEqual({ right: 0, of: 4 });
    expect(s.missedLines).toEqual([1, 2, 3, 4]);
  });
});

describe("gate", () => {
  const perfect = reading([
    { name: "አበበ ከበደ", amount: "1250", phone: "0911223344" },
    { name: "Tolosa Gemechu", amount: "300" },
    { name: "ሰናይት", amount: "45.50" },
    { name: "Hirut Alemu", amount: "999", phone: "0922334455" },
  ]);
  const pages = Array.from({ length: 5 }, (_, i) => ({ ...page, id: `p${i + 1}` }));

  it("passes five perfect pages", () => {
    const score = scoreSet(pages, new Map(pages.map((p) => [p.id, perfect])));
    expect(share(score.amount)).toBe(1);
    const v = gateVerdict(score);
    expect(v).toEqual({ pass: true, reasons: [] });
    expect(formatReport(score, v)).toContain("GATE: PASS");
  });

  it("fails with too few pages, and below either threshold", () => {
    expect(gateVerdict(scoreSet(pages.slice(0, 4), new Map(pages.map((p) => [p.id, perfect])))).pass).toBe(false);
    // one page unread: rows 16/20 = 80 % < 95 %, amount 80 % < 85 %
    const readings = new Map(pages.slice(1).map((p) => [p.id, perfect]));
    const score = scoreSet(pages, readings);
    expect(score.failedReads).toBe(1);
    const v = gateVerdict(score);
    expect(v.pass).toBe(false);
    expect(v.reasons).toEqual(["amount 80.0% < 85.0%", "rows 80.0% < 95.0%"]);
    const report = formatReport(score, v);
    expect(report).toContain("p1 (failed: no_reading)");
    expect(report).toContain("GATE: FAIL");
  });

  it("the report never prints names or phones", () => {
    const report = formatReport(scoreSet(pages, new Map()), gateVerdict(scoreSet(pages, new Map())));
    for (const r of page.rows) expect(report).not.toContain(r.name);
    expect(report).not.toMatch(/09\d{8}|251\d{9}/);
  });
});

describe("parseEvalPage", () => {
  it("accepts a good truth file", () => {
    const r = parseEvalPage({ ...page });
    expect(r.ok).toBe(true);
  });

  it.each([
    [{ ...page, id: "../x" }, "id"],
    [{ ...page, kind: "sales" }, "kind"],
    [{ ...page, photo: "../secret.jpg" }, "photo"],
    [{ ...page, photo: "p1.pdf" }, "photo"],
    [{ ...page, rows: [] }, "rows"],
    [{ ...page, rows: [{ name: "x", value: 12.5 }] }, "rows[0].value"],
    [{ ...page, rows: [{ name: " ", value: 1 }] }, "rows[0].name"],
    [{ ...page, rows: [{ name: "x", value: 1, phone: "12345" }] }, "rows[0].phone"],
  ])("refuses a bad one (%#)", (json, problem) => {
    const r = parseEvalPage(json);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problem.startsWith(problem)).toBe(true);
  });
});
