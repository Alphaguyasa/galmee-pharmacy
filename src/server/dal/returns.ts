import "server-only";
import { addisToday } from "@/lib/ethiopian-date";
import { returnErrorCode, type DayReturnRow, type ReturnErrorCode, type ReturnMethod } from "@/lib/sale-return";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

export type SaleReturnDTO = { id: string; at: string; reason: string; total: number; offDebt: number; moneyBack: number; method: string | null; by: string; restocked: boolean; lines: { lineId: string; qty: number }[] };
export type SaleReturnsDTO = { returns: SaleReturnDTO[]; returnedByLine: Map<string, number>; offDebt: number };

/** The returns of one sale, newest first. */
export async function getSaleReturns(saleId: string): Promise<SaleReturnsDTO> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_sale_returns")
    .select("id, created_at, created_by, reason, total, off_debt, money_back, method, ph_sale_return_lines(sale_line_id, qty, restocked)")
    .eq("sale_id", saleId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("sale_returns_failed");
  const rows = data;
  const people = new Map<string, string>();
  if (rows.length > 0) {
    const found = await supabase.from("profiles").select("user_id, full_name").in("user_id", [...new Set(rows.map((r) => r.created_by))]);
    // read-ok: only the names beside the figures; a line without one stays right.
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

/** What was given back per day, method and person (at most 62 days). */
export async function getReturnsByDay(from: string, to: string): Promise<DayReturnRow[]> {
  await getSession();
  const { data, error } = await (await createClient()).rpc("ph_returns_by_day", { p_from: from, p_to: to });
  if (error) throw new Error("returns_by_day_failed");
  return (data ?? []).map((r) => ({
    day: r.day, method: r.method, staffName: r.staff_name, count: Number(r.returns_count), returned: Number(r.returned), offDebt: Number(r.off_debt), moneyBack: Number(r.money_back),
  }));
}

/** Every line brought back between two moments, at the price it was sold for (for the earnings). */
export async function getReturnedLines(start: string, end: string): Promise<{ itemId: string; qty: number; price: number }[]> {
  await getSession();
  const supabase = await createClient();
  try {
    const { rows } = await readPages(
      (a, b) =>
        supabase
          .from("ph_sale_return_lines")
          .select("item_id, qty, price, ph_sale_returns!inner(created_at)")
          .gte("ph_sale_returns.created_at", start)
          .lt("ph_sale_returns.created_at", end)
          .order("id")
          .range(a, b),
      40_000,
    );
    return rows.map((r) => ({ itemId: r.item_id, qty: Number(r.qty), price: Number(r.price) }));
  } catch {
    throw new Error("returned_lines_failed");
  }
}

/** What came back since a moment, with the day it had been sold: the demand figures take it off that day. */
export async function getReturnsBySoldDay(since: string): Promise<{ itemId: string; soldDay: string; qty: number }[]> {
  await getSession();
  const supabase = await createClient();
  const { rows, capped } = await readPages(
    (a, b) =>
      supabase
        .from("ph_sale_return_lines")
        .select("item_id, qty, ph_sale_returns!inner(created_at, sales!inner(created_at))")
        .gte("ph_sale_returns.created_at", since)
        .order("id")
        .range(a, b),
    20_000,
  );
  if (capped) throw new Error("returns_by_sold_day_capped");
  return rows.map((r) => ({ itemId: r.item_id, qty: Number(r.qty), soldDay: addisToday(new Date(r.ph_sale_returns.sales.created_at)) }));
}

export async function returnSale(input: {
  saleId: string; lines: { lineId: string; qty: number }[]; reason: string; restock: boolean; method?: ReturnMethod; clientRef: string;
}): Promise<{ ok: true } | { ok: false; code: ReturnErrorCode }> {
  await getSession();
  const { error } = await (await createClient()).rpc("ph_return_sale", {
    p_sale: input.saleId, p_lines: input.lines.map((l) => ({ line_id: l.lineId, qty: l.qty })), p_reason: input.reason, p_restock: input.restock,
    p_client_ref: input.clientRef, ...(input.method ? { p_method: input.method } : {}),
  });
  return error ? { ok: false, code: returnErrorCode(error.message) } : { ok: true };
}
