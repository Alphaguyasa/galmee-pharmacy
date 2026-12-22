/** Taking a sale back: how many of each line may still come back, and where the money goes. Sums in cents. */

const cents = (n: number) => Math.round(n * 100);

export const RETURN_METHODS = ["cash", "telebirr", "cbe_birr", "bank"] as const;
export type ReturnMethod = (typeof RETURN_METHODS)[number];
/** Ready reasons; "other" is typed. The words are stored as chosen, in the language of the screen. */
export const RETURN_REASONS = ["wrongMedicine", "wrongQty", "broughtBack", "other"] as const;

export type ReturnableLine = { lineId: string; qty: number; price: number; returned: number };

/** What is left of a line after earlier returns (three decimals, like quantities everywhere). */
export const openQty = (l: Pick<ReturnableLine, "qty" | "returned">): number => Math.max(0, Math.round((l.qty - l.returned) * 1000) / 1000);

export type ReturnSplit = { total: number; offDebt: number; moneyBack: number };

/**
 * The same split the database makes (`ph_return_sale`): what the customer still owes from this very sale comes off the
 * debt first, never more than they owe in all; the rest is given back in money.
 */
export function splitReturn(input: {
  picks: readonly { qty: number; price: number }[];
  /** The part of the sale that was not paid at the till. */
  onCredit: number;
  /** Taken off the debt by earlier returns of this sale. */
  alreadyOffDebt: number;
  /** Everything the customer owes now. */
  balance: number;
}): ReturnSplit {
  const total = cents(input.picks.reduce((s, p) => s + p.qty * p.price, 0));
  const offDebt = Math.max(0, Math.min(total, cents(input.balance), cents(input.onCredit) - cents(input.alreadyOffDebt)));
  return { total: total / 100, offDebt: offDebt / 100, moneyBack: (total - offDebt) / 100 };
}

export type ReturnErrorCode = "notAllowed" | "moreThanSold" | "batchExpired" | "methodRequired" | "reasonRequired" | "notFound" | "locked" | "paused" | "generic";

const CODES: readonly (readonly [string, ReturnErrorCode])[] = [
  ["not_allowed", "notAllowed"],
  ["more_than_sold", "moreThanSold"],
  ["batch_expired", "batchExpired"],
  ["method_required", "methodRequired"],
  ["reason_required", "reasonRequired"],
  ["sale_not_found", "notFound"],
  ["line_not_found", "notFound"],
  ["locked", "locked"],
  ["paused", "paused"],
];

export function returnErrorCode(message: string | null | undefined): ReturnErrorCode {
  return CODES.find(([m]) => message?.startsWith(m))?.[1] ?? "generic";
}

export type DayReturnRow = { day: string; method: string | null; staffName: string; count: number; returned: number; offDebt: number; moneyBack: number };
export type ReturnTotals = { count: number; returned: number; offDebt: number; moneyBack: number; cashBack: number };

export function returnTotals(rows: readonly DayReturnRow[]): ReturnTotals {
  const t = { count: 0, returned: 0, offDebt: 0, moneyBack: 0, cashBack: 0 };
  for (const r of rows) {
    t.count += r.count;
    t.returned += cents(r.returned);
    t.offDebt += cents(r.offDebt);
    t.moneyBack += cents(r.moneyBack);
    if (r.method === "cash") t.cashBack += cents(r.moneyBack);
  }
  return { count: t.count, returned: t.returned / 100, offDebt: t.offDebt / 100, moneyBack: t.moneyBack / 100, cashBack: t.cashBack / 100 };
}
