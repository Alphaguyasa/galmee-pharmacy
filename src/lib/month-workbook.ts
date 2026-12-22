import type { ItemProfit, Profit } from "@/lib/profit";
import type { XlsxCell, XlsxSheet } from "@/lib/xlsx";

/**
 * The week or month as an Excel workbook for the owner's accountant: what was sold and earned, each day, and each
 * medicine. The figures are the ones on the report screens; nothing is added up again here except the day totals.
 */
export type WorkbookDay = { day: string; ethiopian: string; salesCount: number; salesTotal: number; collected: number; repayments: number; cashIn: number; creditGiven: number; /** Worth of what customers brought back that day. */ returned: number };

export type WorkbookLabels = {
  sheet: { summary: string; days: string; medicines: string };
  business: string;
  period: string;
  amount: string;
  medicine: string;
  profit: { sold: string; cost: string; unknownCost: string; earned: string; percent: string; lostTotal: string; returned: string; explain: string; tooMany: string };
  loss: Record<Profit["losses"][number]["kind"], string>;
  day: { date: string; ethiopianDate: string; sales: string; salesTotal: string; takenIn: string; cash: string; repayments: string; credit: string; returned: string };
  total: string;
};

const cents = (n: number) => Math.round(n * 100) / 100;

export function monthWorkbook({
  business,
  period,
  days,
  profit,
  nameOf,
  labels: l,
}: {
  business: string;
  period: string;
  days: readonly WorkbookDay[];
  /** null when the period holds too many sales to work the earnings out. */
  profit: Profit | null;
  nameOf: (itemId: string) => string;
  labels: WorkbookLabels;
}): XlsxSheet[] {
  const sum = (pick: (d: WorkbookDay) => number) => cents(days.reduce((s, d) => s + pick(d), 0));
  const returned = sum((d) => d.returned);
  const summary: XlsxCell[][] = [
    [l.business, business],
    [l.period, period],
    [],
    [null, l.amount],
    [l.day.salesTotal, sum((d) => d.salesTotal)],
    [l.day.takenIn, sum((d) => d.collected + d.repayments)],
    [l.day.cash, sum((d) => d.cashIn)],
    [l.day.credit, sum((d) => d.creditGiven)],
    ...(returned > 0 ? [[l.day.returned, returned]] : []),
    [],
  ];
  if (profit) {
    summary.push(
      [l.profit.sold, profit.sold],
      ...(profit.soldUnknownCost > 0 ? [[l.profit.unknownCost, profit.soldUnknownCost]] : []),
      [l.profit.cost, profit.cost],
      [l.profit.earned, profit.earned],
      ...(profit.percent === null ? [] : [[l.profit.percent, profit.percent]]),
      [],
      ...profit.losses.map((x): XlsxCell[] => [l.loss[x.kind], x.value]),
      [l.profit.lostTotal, profit.lost],
      ...(profit.returned > 0 ? [[l.profit.returned, profit.returned]] : []),
      [],
      [l.profit.explain],
    );
  } else summary.push([l.profit.tooMany]);

  const sheets: XlsxSheet[] = [
    { name: l.sheet.summary, rows: summary },
    {
      name: l.sheet.days,
      rows: [
        [l.day.date, l.day.ethiopianDate, l.day.sales, l.day.salesTotal, l.day.takenIn, l.day.cash, l.day.repayments, l.day.credit, ...(returned > 0 ? [l.day.returned] : [])],
        ...days.map((d): XlsxCell[] => [d.day, d.ethiopian, d.salesCount, d.salesTotal, cents(d.collected + d.repayments), d.cashIn, d.repayments, d.creditGiven, ...(returned > 0 ? [d.returned] : [])]),
        [l.total, null, days.reduce((s, d) => s + d.salesCount, 0), sum((d) => d.salesTotal), sum((d) => d.collected + d.repayments), sum((d) => d.cashIn), sum((d) => d.repayments), sum((d) => d.creditGiven), ...(returned > 0 ? [returned] : [])],
      ],
    },
  ];
  if (profit) {
    sheets.push({
      name: l.sheet.medicines,
      rows: [
        [l.medicine, l.profit.sold, l.profit.cost, l.profit.earned],
        ...profit.items.map((i: ItemProfit): XlsxCell[] => [nameOf(i.itemId), i.sold, i.cost, i.earned]),
        // Medicines without a known cost are not in the list, so this row says what the columns above add up to.
        [l.total, cents(profit.sold - profit.soldUnknownCost), profit.cost, profit.earned],
      ],
    });
  }
  return sheets;
}
