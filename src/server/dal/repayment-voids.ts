import "server-only";
import { statementMarks, VOID_COLUMNS, voidProblem, type StatementMark, type VoidResult } from "@/lib/galmee/repayment-void";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** What each line of one customer's credit book is, by its id. */
export async function getStatementMarks(customerId: string): Promise<Map<string, StatementMark>> {
  await getSession();
  const supabase = await createClient();
  const [refs, voids] = await Promise.all([
    readPages(
      (a, b) => supabase.from("credit_ledger").select("id, ref_table, ref_id").eq("customer_id", customerId).in("ref_table", ["payments", "repayment_voids"]).order("id").range(a, b),
      10_000,
    ),
    readPages((a, b) => supabase.from("repayment_voids").select(VOID_COLUMNS).eq("customer_id", customerId).order("id").range(a, b), 10_000),
  ]);
  return statementMarks(refs.rows, voids.rows);
}

export type RepaymentDTO = { id: string; amount: number; method: string; at: string; reference: string | null; by: string | null };

/** One repayment of one customer that still counts, or null. */
export async function getRepayment(customerId: string, paymentId: string): Promise<RepaymentDTO | null> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select("id, amount, method, reference, created_at, user_id")
    .eq("id", paymentId)
    .eq("customer_id", customerId)
    .is("ref_table", null)
    .maybeSingle();
  if (error) throw new Error("repayment_failed");
  if (!data) return null;
  const person = data.user_id ? await supabase.from("profiles").select("full_name").eq("user_id", data.user_id).maybeSingle() : null;
  return { id: data.id, amount: Number(data.amount), method: data.method, at: data.created_at, reference: data.reference, by: person?.data?.full_name ?? null };
}

export async function voidRepayment(paymentId: string, reason: string): Promise<VoidResult> {
  const { error } = await (await createClient()).rpc("repayment_void", { p_payment: paymentId, p_reason: reason });
  return error ? { ok: false, problem: voidProblem(error.message) } : { ok: true };
}
