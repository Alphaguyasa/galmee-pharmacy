import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { returnErrorCode, type DayReturnRow, type ReturnErrorCode, type ReturnMethod } from "@/lib/sale-return";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

// Not in the generated types until the returns tables are on the live database.
const untyped = async () => (await createClient()) as unknown as SupabaseClient;
/** The data API's "no such table" and "no such function": the database part is not there yet, so nothing is shown. */
const MISSING = new Set(["PGRST205", "PGRST202", "PGRST200", "42P01", "42883"]);

export type SaleReturnDTO = { id: string; at: string; reason: string; total: number; offDebt: number; moneyBack: number; method: string | null; by: string; restocked: boolean; lines: { lineId: string; qty: number }[] };
export type SaleReturnsDTO = { returns: SaleReturnDTO[]; returnedByLine: Map<string, number>; offDebt: number };

/** The returns of one sale, newest first. Null while returns are not available on this database. */
export async function getSaleReturns(saleId: string): Promise<SaleReturnsDTO | null> {
  await getSession();
  const supabase = await untyped();
  const { data, error } = await supabase
    .from("ph_sale_returns")
    .select("id, created_at, created_by, reason, total, off_debt, money_back, method, ph_sale_return_lines(sale_line_id, qty, restocked)")
    .eq("sale_id", saleId)
    .order("created_at", { ascending: false });
  if (error) {
    if (MISSING.has(error.code)) return null;
    throw new Error("sale_returns_failed");
  }
  type Row = { id: string; created_at: string; created_by: string; reason: string; total: number; off_debt: number; money_back: number; method: string | null; ph_sale_return_lines: { sale_line_id: string; qty: number; restocked: boolean }[] };
  const rows = data as unknown as Row[];
  const people = new Map<string, string>();
  if (rows.length > 0) {
    const found = await supabase.from("profiles").select("user_id, full_name").in("user_id", [...new Set(rows.map((r) => r.created_by))]);
    for (const p of found.data ?? []) people.set(p.user_id, p.full_name);
  }
  const returnedByLine = new Map<string, number>();
  for (const l of rows.flatMap((r) => r.ph_sale_return_lines)) returnedByLine.set(l.sale_line_id, (returnedByLine.get(l.sale_line_id) ?? 0) + Number(l.qty));
  return {
    returns: rows.map((r) => ({
      id: r.id, at: r.created_at, reason: r.reason, total: Number(r.total), offDebt: Number(r.off_debt), moneyBack: Number(r.money_back), method: r.method,
      by: people.get(r.created_by) ?? "", restocked: r.ph_sale_return_lines.some((l) => l.restocked),
      lines: r.ph_sale_return_lines.map((l) => ({ lineId: l.sale_line_id, qty: Number(l.qty) })),
    })),
    returnedByLine,
    offDebt: rows.reduce((s, r) => s + Number(r.off_debt), 0),
  };
}

/** What was given back per day, method and person (at most 62 days). Empty while returns are not available. */
export async function getReturnsByDay(from: string, to: string): Promise<DayReturnRow[]> {
  await getSession();
  const { data, error } = await (await untyped()).rpc("ph_returns_by_day", { p_from: from, p_to: to });
  if (error) {
    if (MISSING.has(error.code)) return [];
    throw new Error("returns_by_day_failed");
  }
  type Row = { day: string; method: string | null; staff_name: string; returns_count: number; returned: number; off_debt: number; money_back: number };
  return ((data ?? []) as Row[]).map((r) => ({
    day: r.day, method: r.method, staffName: r.staff_name, count: Number(r.returns_count), returned: Number(r.returned), offDebt: Number(r.off_debt), moneyBack: Number(r.money_back),
  }));
}

/** Every line brought back between two moments, at the price it was sold for (for the earnings). */
export async function getReturnedLines(start: string, end: string): Promise<{ itemId: string; qty: number; price: number }[]> {
  await getSession();
  const supabase = await untyped();
  try {
    const { rows } = await readPages<{ item_id: string; qty: number; price: number }>(
      async (a, b) => {
        const { data, error } = await supabase
          .from("ph_sale_return_lines")
          .select("item_id, qty, price, ph_sale_returns!inner(created_at)")
          .gte("ph_sale_returns.created_at", start)
          .lt("ph_sale_returns.created_at", end)
          .order("id")
          .range(a, b);
        if (error && MISSING.has(error.code)) return { data: [], error: null };
        return { data, error };
      },
      40_000,
    );
    return rows.map((r) => ({ itemId: r.item_id, qty: Number(r.qty), price: Number(r.price) }));
  } catch {
    throw new Error("returned_lines_failed");
  }
}

export async function returnSale(input: {
  saleId: string; lines: { lineId: string; qty: number }[]; reason: string; restock: boolean; method?: ReturnMethod; clientRef: string;
}): Promise<{ ok: true } | { ok: false; code: ReturnErrorCode }> {
  await getSession();
  const { error } = await (await untyped()).rpc("ph_return_sale", {
    p_sale: input.saleId, p_lines: input.lines.map((l) => ({ line_id: l.lineId, qty: l.qty })), p_reason: input.reason, p_restock: input.restock,
    p_client_ref: input.clientRef, ...(input.method ? { p_method: input.method } : {}),
  });
  return error ? { ok: false, code: returnErrorCode(error.message) } : { ok: true };
}
