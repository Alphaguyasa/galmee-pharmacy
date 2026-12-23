import "server-only";
import { CASH_MOVE_COLUMNS, moveProblem, toMoves, type CashMove, type CashMoveRow, type MoveInput, type MoveResult } from "@/lib/galmee/cash-moves";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

/**
 * Money out of the drawer (core table `cash_moves`). It is newer than the generated types, and a database without it
 * answers with an error: then the screens leave it out and the closing counts as before.
 */
type Answer = PromiseLike<{ data: unknown; error: { message: string } | null }>;
type Query = Answer & { gte(c: string, v: string): Query; lte(c: string, v: string): Query; order(c: string, o: { ascending: boolean }): Query; range(from: number, to: number): Query };
type Db = { rpc(fn: string, args: Record<string, unknown>): Answer; from(table: string): { select(columns: string): Query } };
const db = async () => (await createClient()) as unknown as Db;

/** The moves of these business days, newest first (staff get their own, by RLS); null when the database has no such table. */
export async function listCashMoves(from: string, to: string): Promise<CashMove[] | null> {
  const supabase = await db();
  try {
    const { rows } = await readPages(
      (first, last) =>
        supabase
          .from("cash_moves")
          .select(CASH_MOVE_COLUMNS)
          .gte("business_date", from)
          .lte("business_date", to)
          .order("business_date", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(first, last) as PromiseLike<{ data: CashMoveRow[] | null; error: { message: string } | null }>,
      20_000,
    );
    return toMoves(rows);
  } catch {
    return null;
  }
}

export async function recordCashMove(m: MoveInput): Promise<MoveResult> {
  const { error } = await (await db()).rpc("cash_move_record", {
    p_kind: m.kind, p_amount: m.amount, p_category: m.category, p_note: m.note || null, p_method: m.method, p_day: m.day, p_client_ref: m.clientRef,
  });
  return error ? { ok: false, problem: moveProblem(error.message) } : { ok: true };
}

export async function strikeOutCashMove(id: string, reason: string): Promise<MoveResult> {
  const { error } = await (await db()).rpc("cash_move_void", { p_move: id, p_reason: reason });
  return error ? { ok: false, problem: moveProblem(error.message) } : { ok: true };
}
