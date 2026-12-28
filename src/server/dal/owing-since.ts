import "server-only";
import { oldestOpenDebts } from "@/lib/galmee/oldest-debt";
import { readByIds } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

/** Since when each of these customers owes what they owe now. */
export async function owingSince(balances: readonly { customer_id: string | null; balance: number | null }[]): Promise<Map<string, string>> {
  const owing = balances.flatMap((b) => (b.customer_id && Number(b.balance) > 0 ? [b.customer_id] : []));
  if (owing.length === 0) return new Map();
  const supabase = await createClient();
  const debts = await readByIds(owing, (some, from, to) =>
    supabase.from("credit_ledger").select("customer_id, amount, created_at, ref_table").eq("type", "debt").in("customer_id", some).order("id").range(from, to),
  );
  return oldestOpenDebts(balances, debts);
}
