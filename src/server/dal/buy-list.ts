import "server-only";
import { buildBuyList, orderByRunOut, topSoldItemIds, type BuyList, type SoldLineInput } from "@/lib/buy-list";
import { keptQty } from "@/lib/net-of-returns";
import type { StockForecast } from "@/lib/stock-forecast";
import { createClient } from "@/lib/supabase/server";
import { readPages } from "@/lib/read-pages";
import { getSession } from "./session";
import { getStockForecasts, listStock } from "./stock";
import { walkoutRanking } from "./walkouts";

/** Sales read for the fast-mover list. A busy pharmacy makes well under this many in a week. */
const WEEK_SALES_CAP = 5000;

/**
 * Everything the weekly buy list needs, read with the caller's own rights: row-level
 * security keeps every query inside the caller's business.
 */
export async function getBuyList(
  now: Date = new Date(),
): Promise<BuyList & { salesCapped: boolean; forecasts: Record<string, StockForecast> }> {
  await getSession();
  const supabase = await createClient();
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [walkouts, expiring, sales] = await Promise.all([
    walkoutRanking(7),
    listStock({ filter: "expiring" }),
    readPages(
      (from, to) =>
        supabase
          .from("sales")
          .select("id, sale_lines(item_id, qty, ph_sale_return_lines(qty))")
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      WEEK_SALES_CAP,
    ),
  ]);

  const sold: SoldLineInput[] = sales.rows.flatMap((s) => s.sale_lines.map((l) => ({ itemId: l.item_id, qty: keptQty(l) }))).filter((l) => l.qty > 0);
  const topIds = topSoldItemIds(sold);

  let stock: { itemId: string; names: { en: string; am: string | null; om: string | null }; qtyOnHand: number; reorderLevel: number }[] = [];
  if (topIds.length > 0) {
    const { data, error } = await supabase
      .from("item_stock")
      .select("item_id, name_en, name_am, name_om, qty_on_hand, reorder_level")
      .in("item_id", topIds);
    if (error) throw new Error("buy_list_stock_failed");
    stock = data
      .filter((r) => r.item_id !== null)
      .map((r) => ({
        itemId: r.item_id!,
        names: { en: r.name_en ?? "", am: r.name_am, om: r.name_om },
        qtyOnHand: Number(r.qty_on_hand ?? 0),
        reorderLevel: Number(r.reorder_level ?? 0),
      }));
  }

  const list = buildBuyList({
      walkouts,
      sold,
      stock,
      expiring: expiring.map((e) => ({
        itemId: e.itemId,
        names: e.names,
        qtyOnHand: e.qtyOnHand,
        daysLeft: e.daysLeft,
        nextExpiry: e.nextExpiry,
      })),
  });
  // Items expected to run out before the next delivery go first (a failed forecast read just keeps the old order).
  const forecasts = await getStockForecasts(list.fastMovers);
  return {
    ...list,
    fastMovers: orderByRunOut(list.fastMovers, forecasts),
    forecasts,
    salesCapped: sales.capped,
  };
}
