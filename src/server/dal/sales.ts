import "server-only";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { parseAmountOver, saleErrorCode, type SaleErrorCode } from "@/lib/sale-errors";
import { getSession } from "./session";

export const SELL_SEARCH_LIMIT = 30;

export type SellableItemDTO = {
  itemId: string;
  names: { en: string; am: string | null; om: string | null };
  sku: string | null;
  unit: string;
  price: number;
  qtyOnHand: number;
  daysLeft: number | null;
};

export type { SaleErrorCode };

export type SaleResult =
  | { ok: true; saleId: string; total: number }
  | { ok: false; code: SaleErrorCode; amountOver?: number };

type StockRow = {
  item_id: string | null;
  name_en: string | null;
  name_am: string | null;
  name_om: string | null;
  sku: string | null;
  unit: string | null;
  price: number | null;
  qty_on_hand: number | null;
  days_left: number | null;
};

const toSellable = (row: StockRow): SellableItemDTO => ({
  itemId: row.item_id ?? "",
  names: { en: row.name_en ?? "", am: row.name_am, om: row.name_om },
  sku: row.sku,
  unit: row.unit ?? "",
  price: row.price ?? 0,
  qtyOnHand: row.qty_on_hand ?? 0,
  daysLeft: row.days_left,
});

export async function searchSellable(q: string): Promise<SellableItemDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_stock_list", { p_q: q, p_filter: "all", p_limit: SELL_SEARCH_LIMIT });
  if (error) throw new Error("sell_search_failed");
  return data.map(toSellable);
}

/** Far more medicines than any pharmacy keeps; only a guard against reading for ever. */
const SELL_CATALOGUE_CAP = 20_000;

/**
 * The whole sellable list, for the till's offline search (the phone sorts what it finds). Read page by page from the
 * view behind `ph_stock_list`, which stops at 500: a medicine past that could not be sold without a network.
 */
export async function sellableCatalogue(): Promise<SellableItemDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) => supabase.from("ph_item_expiry").select("item_id, name_en, name_am, name_om, sku, unit, price, qty_on_hand, days_left").order("item_id").range(from, to),
    SELL_CATALOGUE_CAP,
  );
  return rows.map(toSellable);
}

/** Prices and the total are decided by the database; the phone only sends items and quantities. */
export async function recordSale(input: {
  lines: { itemId: string; qty: number }[];
  payment: string;
  customerId?: string;
  clientRef: string;
  overrideReason?: string;
  paidNow?: { amount: number; method: string };
}): Promise<SaleResult> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_record_sale", {
    p_lines: input.lines.map((l) => ({ item_id: l.itemId, qty: l.qty })),
    p_payment: input.payment,
    p_customer: input.customerId,
    p_client_ref: input.clientRef,
    p_override_reason: input.overrideReason,
    ...(input.paidNow ? { p_paid: input.paidNow.amount, p_paid_method: input.paidNow.method } : {}),
  });
  if (error || !data?.[0]) {
    const code = saleErrorCode(error?.message);
    if (code === "creditLimit" || code === "overrideNotPermitted")
      return { ok: false, code, amountOver: parseAmountOver(error?.details) };
    return { ok: false, code };
  }
  return { ok: true, saleId: data[0].sale_id, total: data[0].total };
}

/** Whether the database can split a sale into a part paid now and a part on credit. The till shows the field only then. */
export async function partPaymentOn(): Promise<boolean> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_part_payment_on" as never);
  return !error && (data as unknown) === true;
}
