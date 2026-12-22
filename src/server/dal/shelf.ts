import "server-only";
import { addisToday } from "@/lib/ethiopian-date";
import { findPriceProblems, type PriceProblem } from "@/lib/price-check";
import { readPages } from "@/lib/read-pages";
import type { CountItem } from "@/lib/shelf-count";
import { slowStock, type SlowItem } from "@/lib/slow-stock";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** More medicines than any pharmacy lists. */
const ITEM_CAP = 10_000;

type Names = { en: string; am: string | null; om: string | null };
export type PriceProblemDTO = PriceProblem<{ id: string; names: Names; unit: string; price: number; cost: number }>;

/** Prices that no longer fit the newest delivery's cost. Owners and managers only: it shows costs. */
export async function getPriceCheck(): Promise<{ problems: PriceProblemDTO[]; markup: number | null }> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("items")
        .select("id, name_en, name_am, name_om, unit, price, cost, stock_batches(cost)")
        .eq("active", true)
        .gt("stock_batches.cost", 0)
        .order("received_at", { referencedTable: "stock_batches", ascending: false })
        .limit(1, { referencedTable: "stock_batches" })
        .order("id")
        .range(from, to),
    ITEM_CAP,
  );
  return findPriceProblems(
    rows.map((i) => ({
      id: i.id,
      names: { en: i.name_en ?? "", am: i.name_am, om: i.name_om },
      unit: i.unit ?? "",
      price: Number(i.price ?? 0),
      cost: Number(i.stock_batches[0]?.cost ?? i.cost ?? 0),
    })),
  );
}

/** Changes only the selling price, and only if it is still the one the screen showed. */
export async function setPrice(input: {
  itemId: string;
  expected: number;
  price: number;
}): Promise<{ ok: true } | { ok: false; code: "changed" | "generic" }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .update({ price: input.price })
    .eq("id", input.itemId)
    .eq("price", input.expected)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, code: "generic" };
  return data ? { ok: true } : { ok: false, code: "changed" };
}

type SlowDTO = SlowItem<{
  id: string;
  names: Names;
  unit: string;
  batches: { qty: number; cost: number; receivedDay: string; expiryDay: string | null }[];
  lastSoldDay: string | null;
}>;

/** Stock on the shelf with no sale for `days`, and the money in it. */
export async function getSlowStock(days: number): Promise<{ rows: SlowDTO[]; total: number }> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("items")
        .select("id, name_en, name_am, name_om, unit, stock_batches(qty, cost, received_at, expiry_date), stock_movements(created_at)")
        .eq("active", true)
        .gt("stock_batches.qty", 0)
        .eq("stock_movements.type", "out")
        .order("created_at", { referencedTable: "stock_movements", ascending: false })
        .limit(1, { referencedTable: "stock_movements" })
        .order("id")
        .range(from, to),
    ITEM_CAP,
  );
  return slowStock(
    rows.map((i) => ({
      id: i.id,
      names: { en: i.name_en ?? "", am: i.name_am, om: i.name_om },
      unit: i.unit ?? "",
      batches: i.stock_batches.map((b) => ({
        qty: Number(b.qty),
        cost: Number(b.cost),
        receivedDay: addisToday(new Date(b.received_at)),
        expiryDay: b.expiry_date,
      })),
      lastSoldDay: i.stock_movements[0]?.created_at ? addisToday(new Date(i.stock_movements[0].created_at)) : null,
    })),
    days,
    addisToday(),
  );
}

/** Every medicine with stock in the book, for counting the shelf. */
export async function listCountItems(): Promise<CountItem[]> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("items")
        .select("id, name_en, name_am, name_om, sku, unit, stock_batches(id, batch_no, qty, cost, expiry_date)")
        .eq("active", true)
        .gt("stock_batches.qty", 0)
        .order("expiry_date", { referencedTable: "stock_batches", ascending: true, nullsFirst: false })
        .order("name_en")
        .order("id")
        .range(from, to),
    ITEM_CAP,
  );
  return rows
    .filter((i) => i.stock_batches.length > 0)
    .map((i) => ({
      id: i.id,
      names: { en: i.name_en ?? "", am: i.name_am, om: i.name_om },
      sku: i.sku,
      unit: i.unit ?? "",
      batches: i.stock_batches.map((b) => ({
        id: b.id,
        batchNo: b.batch_no,
        qty: Number(b.qty),
        cost: Number(b.cost),
        expiryDate: b.expiry_date,
      })),
    }));
}
