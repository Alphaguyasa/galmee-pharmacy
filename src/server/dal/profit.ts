import "server-only";
import { computeProfit, type ItemProfit, type Profit } from "@/lib/profit";
import { dayStartUtc, shiftDay } from "@/lib/galmee/eth-calendar";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getReturnedLines } from "./returns";
import { getSession } from "./session";

/** Rows read for one period. Past this the figures would be partial, so none are shown. */
const ROW_CAP = 40_000;
const TOP = 10;

type Names = { en: string; am: string | null; om: string | null };
export type ProfitDTO = Omit<Profit, "items"> & { best: (ItemProfit & { names: Names })[]; atLoss: (ItemProfit & { names: Names })[] };

/**
 * Owners and managers only: it shows what the pharmacy earns. `null` when the period holds too many sales to add up
 * here. `pick` chooses the medicines whose names are needed.
 */
async function loadProfit(from: string, to: string, pick: (p: Profit) => ItemProfit[]): Promise<{ profit: Profit; names: Map<string, Names> } | null> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") throw new Error("forbidden");
  const supabase = await createClient();
  const start = dayStartUtc(from);
  const end = dayStartUtc(shiftDay(to, 1));
  const [sales, movements] = await Promise.all([
    readPages(
      (a, b) =>
        supabase
          .from("sales")
          .select("id, sale_lines(item_id, qty, price)")
          .gte("created_at", start)
          .lt("created_at", end)
          .order("id")
          .range(a, b),
      ROW_CAP,
    ),
    readPages(
      (a, b) =>
        supabase
          .from("stock_movements")
          .select("item_id, type, qty, reason, stock_batches(cost)")
          // Sales and corrections, and boxes put back after a return; deliveries are not a cost of sales.
          .or("type.in.(out,adjust),ref_table.eq.ph_sale_returns")
          .gte("created_at", start)
          .lt("created_at", end)
          .order("id")
          .range(a, b),
      ROW_CAP,
    ),
  ]);
  if (sales.capped || movements.capped) return null;
  const takenBack = await getReturnedLines(start, end);

  const profit = computeProfit(
    sales.rows.flatMap((s) => s.sale_lines.map((l) => ({ itemId: l.item_id, qty: Number(l.qty), price: Number(l.price) }))),
    movements.rows.map((m) => ({
      itemId: m.item_id,
      type: m.type,
      qty: Number(m.qty),
      reason: m.reason,
      cost: Number(m.stock_batches?.cost ?? 0),
    })),
    takenBack,
  );
  const ids = [...new Set(pick(profit).map((i) => i.itemId))];
  const names = new Map<string, Names>();
  const found = await readByIds(ids, (some, a, b) => supabase.from("items").select("id, name_en, name_am, name_om").in("id", some).order("id").range(a, b));
  for (const i of found) names.set(i.id, { en: i.name_en ?? "", am: i.name_am, om: i.name_om });
  return { profit, names };
}

const bestOf = (p: Profit) => p.items.filter((i) => i.earned > 0).slice(0, TOP);
const lossOf = (p: Profit) => p.items.filter((i) => i.earned < 0).reverse().slice(0, TOP);

/** The earnings with the ten best and the ten worst medicines, for the screen. */
export async function getProfit(from: string, to: string): Promise<ProfitDTO | null> {
  const loaded = await loadProfit(from, to, (p) => [...bestOf(p), ...lossOf(p)]);
  if (!loaded) return null;
  const { profit, names } = loaded;
  const { items: _items, ...totals } = profit;
  void _items;
  const named = (list: ItemProfit[]) => list.flatMap((i) => (names.has(i.itemId) ? [{ ...i, names: names.get(i.itemId)! }] : []));
  return { ...totals, best: named(bestOf(profit)), atLoss: named(lossOf(profit)) };
}

/** The same earnings with every medicine, for the Excel file. */
export async function getFullProfit(from: string, to: string) {
  return loadProfit(from, to, (p) => p.items);
}
