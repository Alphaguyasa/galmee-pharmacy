import "server-only";
import type { Database } from "@/lib/database.types";
import { readPages } from "@/lib/read-pages";
import { sortSuppliers, supplierError, type SupplierBalance, type SupplierEntry, type SupplierError } from "@/lib/supplier-book";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** What the business owes to its suppliers (`ph_supplier_entries`, `ph_supplier_balances`). */
type BalanceRow = Pick<Database["public"]["Views"]["ph_supplier_balances"]["Row"], "supplier_id" | "name" | "phone" | "active" | "balance" | "next_due" | "oldest_open_day">;
const BALANCE = "supplier_id, name, phone, active, balance, next_due, oldest_open_day";
const CAP = 5_000;

const toBalance = (r: BalanceRow): SupplierBalance => ({
  // The view always has these; its types only cannot say so.
  id: r.supplier_id ?? "", name: r.name ?? "", phone: r.phone, active: r.active ?? false, balance: Number(r.balance), nextDue: r.next_due, openSince: r.oldest_open_day,
});

/** Owner and managers only: it shows what goods cost and what the business owes. */
export async function mayUseSuppliers(): Promise<boolean> {
  const { profile } = await getSession();
  return profile.role === "owner" || profile.role === "manager";
}

/** Every supplier with what is owed, first to pay first; null for staff. */
export async function listSupplierBalances(): Promise<SupplierBalance[] | null> {
  if (!(await mayUseSuppliers())) return null;
  const supabase = await createClient();
  const { rows } = await readPages((a, b) => supabase.from("ph_supplier_balances").select(BALANCE).order("supplier_id").range(a, b), CAP);
  return sortSuppliers(rows.map(toBalance));
}

export type SupplierBookDTO = SupplierBalance & { entries: SupplierEntry[] };

/** One supplier with its whole book; null when there is none, or for staff. */
export async function getSupplierBook(id: string): Promise<SupplierBookDTO | null> {
  if (!(await mayUseSuppliers())) return null;
  const supabase = await createClient();
  const balance = await supabase.from("ph_supplier_balances").select(BALANCE).eq("supplier_id", id).maybeSingle();
  if (balance.error) throw new Error("supplier_book_failed");
  if (!balance.data) return null;
  const { rows } = await readPages(
    (a, b) =>
      supabase
        .from("ph_supplier_entries")
        .select("id, kind, amount, day, due_date, method, note, created_at, void_reason")
        .eq("supplier_id", id)
        .order("day")
        .order("created_at")
        .order("id")
        .range(a, b),
    CAP,
  );
  return {
    ...toBalance(balance.data),
    entries: rows.map((e) => ({
      id: e.id, kind: e.kind === "payment" ? "payment" : "bill", amount: Number(e.amount), day: e.day, createdAt: e.created_at, dueDay: e.due_date, method: e.method, note: e.note, voidReason: e.void_reason,
    })),
  };
}

/** Cash paid to suppliers on these days, for the note beside the drawer; 0 for staff. */
export async function supplierCashPaid(from: string, to: string): Promise<number> {
  if (!(await mayUseSuppliers())) return 0;
  const supabase = await createClient();
  const { rows } = await readPages(
    (a, b) => supabase.from("ph_supplier_entries").select("id, amount").eq("kind", "payment").eq("method", "cash").is("void_reason", null).gte("day", from).lte("day", to).order("id").range(a, b),
    CAP,
  );
  return rows.reduce((s, r) => s + Math.round(Number(r.amount) * 100), 0) / 100;
}

type Saved = { ok: true; id: string } | { ok: false; error: SupplierError };
const failed = (message: string | undefined): Saved => ({ ok: false, error: supplierError(message ?? "") });

export type NewEntry = { supplier: string; kind: "bill" | "payment"; amount: number; clientRef: string; day: string; due: string | null; method: Database["public"]["Enums"]["pay_method"] | null; note: string | null };

export async function recordSupplierEntry(e: NewEntry): Promise<Saved> {
  const { data, error } = await (await createClient()).rpc("ph_supplier_entry", {
    p_supplier: e.supplier, p_kind: e.kind, p_amount: e.amount, p_client_ref: e.clientRef, p_day: e.day, p_due: e.kind === "bill" ? (e.due ?? undefined) : undefined, p_method: e.kind === "payment" ? (e.method ?? undefined) : undefined, p_note: e.note ?? undefined,
  });
  return error || !data ? failed(error?.message) : { ok: true, id: data };
}

export async function strikeOutSupplierEntry(entry: string, reason: string): Promise<Saved> {
  const { data, error } = await (await createClient()).rpc("ph_supplier_void", { p_entry: entry, p_reason: reason });
  return error || !data ? failed(error?.message) : { ok: true, id: data };
}
