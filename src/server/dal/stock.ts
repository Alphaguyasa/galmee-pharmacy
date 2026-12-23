import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addisToday } from "@/lib/ethiopian-date";
import { takeReturnsOff } from "@/lib/net-of-returns";
import { forecastStockOut, LEAD_DAYS, type StockForecast } from "@/lib/stock-forecast";
import { chunks, readPages } from "@/lib/read-pages";
import { getReturnsBySoldDay } from "./returns";
import { getSession } from "./session";

export const STOCK_FILTERS = ["all", "urgent", "expiring", "low"] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];
export const STOCK_PAGE_LIMIT = 200;

export type StockRowDTO = {
  itemId: string;
  names: { en: string; am: string | null; om: string | null };
  unit: string;
  qtyOnHand: number;
  reorderLevel: number;
  batchCount: number;
  nextExpiry: string | null;
  daysLeft: number | null;
  stockValue: number;
};

export type ExpiryTotalsDTO = {
  valueExpired: number;
  value30: number;
  value3089: number;
  itemsExpired: number;
  items30: number;
  items3089: number;
  itemsLow: number;
};

export async function listStock(input: { q?: string; filter: StockFilter }): Promise<StockRowDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_stock_list", {
    p_q: input.q,
    p_filter: input.filter,
    p_limit: STOCK_PAGE_LIMIT,
  });
  if (error) throw new Error("stock_list_failed");
  return data.map((row) => ({
    itemId: row.item_id ?? "",
    names: { en: row.name_en ?? "", am: row.name_am, om: row.name_om },
    unit: row.unit ?? "",
    qtyOnHand: row.qty_on_hand ?? 0,
    reorderLevel: row.reorder_level ?? 0,
    batchCount: row.batch_count ?? 0,
    nextExpiry: row.next_expiry,
    daysLeft: row.days_left,
    stockValue: row.stock_value ?? 0,
  }));
}

export async function getExpiryTotals(): Promise<ExpiryTotalsDTO> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_expiry_totals");
  if (error || !data?.[0]) throw new Error("expiry_totals_failed");
  const row = data[0];
  return {
    valueExpired: row.value_expired,
    value30: row.value_30,
    // The screen shows 30 to 89 days as one amber figure. Added here only for display;
    // both parts are already rounded to cents by the database.
    value3089: Math.round((row.value_60 + row.value_90) * 100) / 100,
    itemsExpired: row.items_expired,
    items30: row.items_30,
    items3089: row.items_90,
    itemsLow: row.items_low,
  };
}

/** Owner and manager only, enforced again by the database. Returns false when refused. */
export async function writeOffExpiredStock(itemId: string): Promise<boolean> {
  await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_write_off_expired", { p_item: itemId });
  return !error;
}

const FORECAST_ROW_LIMIT = 20_000;

/**
 * What was sold per medicine and Addis Ababa day in the last `days` days, returns taken off; every medicine, or only
 * `ids`. Null when it could not be read completely: half of the sales would make a wrong forecast.
 */
export async function getSoldPerDay(days: number, ids?: string[]): Promise<Map<string, Map<string, number>> | null> {
  const since = new Date(Date.parse(`${addisToday()}T00:00:00+03:00`) - days * 86_400_000).toISOString();
  const supabase = await createClient();
  const page = (some: string[] | null) =>
    readPages(
      (from, to) => {
        const q = supabase.from("stock_movements").select("item_id, qty, created_at").eq("type", "out").gte("created_at", since);
        return (some ? q.in("item_id", some) : q).order("id").range(from, to);
      },
      FORECAST_ROW_LIMIT,
    );
  const reads = await Promise.all([getReturnsBySoldDay(since), Promise.all((ids ? chunks(ids) : [null]).map(page))]).catch(() => null);
  if (!reads || reads[1].some((r) => r.capped)) return null;
  const gross = new Map<string, Map<string, number>>();
  for (const m of reads[1].flatMap((r) => r.rows)) {
    const q = Number(m.qty);
    if (!(q > 0) || !m.item_id || !m.created_at) continue;
    const d = addisToday(new Date(m.created_at));
    const perItem = gross.get(m.item_id) ?? new Map<string, number>();
    perItem.set(d, (perItem.get(d) ?? 0) + q);
    gross.set(m.item_id, perItem);
  }
  return takeReturnsOff(gross, reads[0]);
}

/**
 * Stock-out forecasts for the rows on screen: items that, at the expected pace, run out within the lead time
 * (LEAD_DAYS). Reads only this business's sales movements of the last 90 days (RLS), grouped per Addis Ababa day.
 * A failed read just means no chips.
 */
export async function getStockForecasts(rows: { itemId: string; qtyOnHand: number }[]): Promise<Record<string, StockForecast>> {
  await getSession();
  const ids = rows.filter((r) => r.qtyOnHand > 0).map((r) => r.itemId).filter(Boolean);
  if (ids.length === 0) return {};
  const today = addisToday();
  const sold = await getSoldPerDay(90, ids);
  if (!sold) return {};
  const out: Record<string, StockForecast> = {};
  for (const r of rows) {
    const s = sold.get(r.itemId);
    if (!s) continue;
    const f = forecastStockOut({ sold: s, onHand: r.qtyOnHand, today });
    if (f && f.days < LEAD_DAYS) out[r.itemId] = f;
  }
  return out;
}

