/**
 * Since when a customer owes what is owed today. Payments settle the oldest debts first, so the newest debts that add up
 * to the balance are the open ones. (`customer_balances.oldest_debt_at` is the first debt ever, also one paid long ago.)
 */
export type DebtRow = { customer_id: unknown; amount: unknown; created_at: unknown; type?: unknown; ref_table?: unknown };

const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);

/** Customer id to the moment of the oldest debt still open; whoever owes nothing is not in it. */
export function oldestOpenDebts(balances: readonly { customer_id: unknown; balance: unknown }[], ledger: readonly DebtRow[]): Map<string, string> {
  const debts = new Map<string, { at: string; amount: number }[]>();
  for (const l of ledger) {
    // The line that takes a wrong repayment back is written as a debt, but nobody bought anything that day.
    if ((l.type !== undefined && l.type !== "debt") || l.ref_table === "repayment_voids" || !l.customer_id || !l.created_at) continue;
    const id = String(l.customer_id);
    const list = debts.get(id) ?? [];
    list.push({ at: String(l.created_at), amount: cents(l.amount) });
    debts.set(id, list);
  }
  const out = new Map<string, string>();
  for (const b of balances) {
    let open = cents(b.balance);
    if (!b.customer_id || !(open > 0)) continue;
    const id = String(b.customer_id);
    for (const d of (debts.get(id) ?? []).sort((x, y) => Date.parse(y.at) - Date.parse(x.at))) {
      out.set(id, d.at);
      open -= d.amount;
      if (open <= 0) break;
    }
  }
  return out;
}
