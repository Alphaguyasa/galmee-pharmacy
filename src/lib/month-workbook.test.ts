import { describe, expect, it } from "vitest";
import { monthWorkbook, type WorkbookDay, type WorkbookLabels } from "./month-workbook";
import { computeProfit } from "./profit";

const labels = {
  sheet: { summary: "Summary", days: "Days", medicines: "Medicines" }, business: "Pharmacy", period: "Period", amount: "Birr", medicine: "Medicine", total: "Total",
  profit: { sold: "Sold", cost: "Cost", unknownCost: "No cost", earned: "Earned", percent: "Percent", lostTotal: "Lost", returned: "Returned", explain: "Before rent", tooMany: "Too many" },
  loss: { expired: "Expired", damaged: "Damaged", lost: "Missing", count: "Count", other: "Other" },
  day: { date: "Date", ethiopianDate: "Eth", sales: "Sales", salesTotal: "Sales total", takenIn: "Taken in", cash: "Cash", repayments: "Repaid", credit: "Credit", returned: "Brought back" },
} satisfies WorkbookLabels;
const day = (d: string, over: Partial<WorkbookDay> = {}): WorkbookDay => ({ day: d, ethiopian: `e ${d}`, salesCount: 2, salesTotal: 100.1, collected: 80.1, repayments: 20.2, cashIn: 60, returned: 0, creditGiven: 20, ...over });
const profit = computeProfit(
  [{ itemId: "a", qty: 2, price: 50 }, { itemId: "b", qty: 1, price: 30 }, { itemId: "c", qty: 1, price: 70.2 }],
  [
    { itemId: "a", type: "out", qty: 2, reason: "sale", cost: 30 },
    { itemId: "b", type: "out", qty: 1, reason: "sale", cost: 40 },
    { itemId: "c", type: "out", qty: 1, reason: "sale", cost: 0 },
  ],
);
const make = (p: typeof profit | null) => monthWorkbook({ business: "Test Pharmacy", period: "Tahsas 2019", days: [day("2026-12-10"), day("2026-12-11", { salesCount: 1 })], profit: p, nameOf: (id) => `Medicine ${id}`, labels });

describe("monthWorkbook", () => {
  it("puts the same figures on the three sheets", () => {
    const [summary, days, medicines] = make(profit);
    const value = (label: string) => summary.rows.find((r) => r[0] === label)?.[1];
    expect([value("Pharmacy"), value("Period")]).toEqual(["Test Pharmacy", "Tahsas 2019"]);
    expect([value("Sales total"), value("Taken in")]).toEqual([200.2, 200.6]);
    expect([value("Sold"), value("No cost"), value("Cost"), value("Earned")]).toEqual([200.2, 70.2, 100, 30]);
    expect(days.rows.at(-1)).toEqual(["Total", null, 3, 200.2, 200.6, 120, 40.4, 40]);
    expect(medicines.rows.slice(1)).toEqual([["Medicine a", 100, 60, 40], ["Medicine b", 30, 40, -10], ["Total", 130, 100, 30]]);
  });
  it("adds up: the medicines' columns match their total row", () => {
    const rows = make(profit)[2].rows;
    for (const c of [1, 2, 3]) expect(rows.slice(1, -1).reduce((s, r) => s + Number(r[c]), 0)).toBeCloseTo(Number(rows.at(-1)![c]), 2);
  });
  it("says so instead of showing part of the earnings when there is too much to add up", () => {
    const sheets = make(null);
    expect(sheets.map((s) => s.name)).toEqual(["Summary", "Days"]);
    expect(sheets[0].rows.at(-1)).toEqual(["Too many"]);
  });

  it("adds what was brought back only when something was", () => {
    const flat = (sheets: ReturnType<typeof make>) => JSON.stringify(sheets.map((x) => x.rows));
    expect(flat(make(profit))).not.toContain("Brought back");
    const [summary, days] = monthWorkbook({ business: "P", period: "T", days: [day("2026-12-10", { returned: 40 }), day("2026-12-11", { returned: 2.5 })], profit: null, nameOf: String, labels });
    expect(summary.rows).toContainEqual(["Brought back", 42.5]);
    expect(days.rows[0].at(-1)).toBe("Brought back");
    expect(days.rows.slice(1).map((r) => r.at(-1))).toEqual([40, 2.5, 42.5]);
  });
});
