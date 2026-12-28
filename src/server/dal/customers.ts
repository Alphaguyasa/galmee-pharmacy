import "server-only";
import type { Buyer } from "@/lib/customer-pick";
import { phoneSearch } from "@/lib/phone";
import { sameName } from "@/lib/same-name";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { owingSince } from "./owing-since";
import { getSession } from "./session";

export type CustomerRowDTO = {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  oldestDebtAt: string | null;
};
export type CreditTotalsDTO = { totalOwed: number; customersOwing: number };
export type StatementEntryDTO = {
  id: string;
  type: "debt" | "repayment";
  amount: number;
  dueDate: string | null;
  createdAt: string;
  balanceAfter: number;
  /** Medicine brought back, not money paid. */
  isReturn: boolean;
};
export type RepaymentResult =
  | { ok: true }
  | { ok: false; code: "overBalance" | "notFound" | "generic" };

export const CUSTOMER_PAGE_LIMIT = 200;

export async function listCustomers(input: { q?: string; owing: boolean }): Promise<CustomerRowDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_customer_list", {
    // A number is looked for without its 0 or +251, so both ways of writing it are found.
    p_q: input.q && (phoneSearch(input.q) ?? input.q),
    p_owing: input.owing,
    p_limit: CUSTOMER_PAGE_LIMIT,
  });
  if (error) throw new Error("customers_failed");
  const since = await owingSince(data);
  return data.map((row) => ({
    id: row.customer_id ?? "",
    name: row.name ?? "",
    phone: row.phone,
    balance: row.balance ?? 0,
    oldestDebtAt: since.get(row.customer_id ?? "") ?? null,
  }));
}

/** Every customer by name, for the credit sale: somebody who owes nothing yet must be found there too. */
export async function listBuyers(): Promise<Buyer[]> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages((from, to) => supabase.from("customers").select("id, name, phone").order("name").order("id").range(from, to), 20_000);
  return rows;
}

/** Everyone who owes something, the oldest credit first. The list on the customers screen stops at 200; reminders must not. */
export async function listOwing(): Promise<{ rows: CustomerRowDTO[]; capped: boolean }> {
  await getSession();
  const supabase = await createClient();
  const { rows, capped } = await readPages(
    (from, to) =>
      supabase
        .from("customer_balances")
        .select("customer_id, name, phone, balance")
        .gt("balance", 0)
        .order("oldest_debt_at", { ascending: true, nullsFirst: false })
        .order("customer_id")
        .range(from, to),
    5000,
  );
  const since = await owingSince(rows);
  const owing = rows.map((r) => ({ id: r.customer_id ?? "", name: r.name ?? "", phone: r.phone, balance: r.balance ?? 0, oldestDebtAt: since.get(r.customer_id ?? "") ?? null }));
  return { rows: owing.sort((a, b) => Date.parse(a.oldestDebtAt ?? "9999-12-31") - Date.parse(b.oldestDebtAt ?? "9999-12-31")), capped };
}

export async function getCreditTotals(): Promise<CreditTotalsDTO> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_credit_totals");
  if (error || !data?.[0]) throw new Error("credit_totals_failed");
  return { totalOwed: data[0].total_owed, customersOwing: data[0].customers_owing };
}

export async function getCustomer(id: string): Promise<CustomerRowDTO | null> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_balances")
    .select("customer_id, name, phone, balance")
    .eq("customer_id", id)
    .maybeSingle();
  if (error) throw new Error("customer_failed");
  if (!data) return null;
  return {
    id: data.customer_id ?? id,
    name: data.name ?? "",
    phone: data.phone,
    balance: data.balance ?? 0,
    oldestDebtAt: (await owingSince([data])).get(id) ?? null,
  };
}

/** Lines of the credit book shown at first, and at most (the database gives no more than 500). */
export const STATEMENT_FIRST = 100;
export const STATEMENT_ALL = 500;

export async function getStatement(customerId: string, limit: number = STATEMENT_FIRST): Promise<StatementEntryDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_customer_statement", { p_customer: customerId, p_limit: limit });
  if (error) throw new Error("statement_failed");
  return data.map((row) => ({
    id: row.id,
    type: row.type === "debt" ? "debt" : "repayment",
    amount: row.amount,
    dueDate: row.due_date,
    createdAt: row.created_at,
    balanceAfter: row.balance_after,
    isReturn: (row as { is_return?: boolean }).is_return === true,
  }));
}

export type CustomerInput = { name: string; phone?: string; creditLimit?: number; notes?: string };
export type CustomerSaveResult = { ok: true; id: string } | { ok: false; code: "generic" } | { ok: false; code: "phoneTaken" | "sameName"; other: { id: string; name: string } };

/** The customer who already has this phone, however it was written (0911..., +251911...), or null. */
async function phoneOwner(phone: string, exceptId?: string): Promise<{ id: string; name: string } | null> {
  const supabase = await createClient();
  const digits = phone.replace(/^(\+251|0)/, "");
  let query = supabase.from("customers").select("id, name").in("phone", [`0${digits}`, `+251${digits}`]).order("created_at").limit(1);
  if (exceptId) query = query.neq("id", exceptId);
  const { data, error } = await query;
  // "Nobody has this phone" must be true, or one buyer gets two books.
  if (error) throw new Error("phone_check_failed");
  return data[0] ?? null;
}

/** A customer of this name who has no phone either, or null: two of them cannot be told apart, and one of them is the form sent twice. */
async function nameWithoutPhone(name: string): Promise<{ id: string; name: string } | null> {
  const supabase = await createClient();
  const like = name.trim().replace(/[\\%_]/g, "\\$&").replace(/\s+/g, "%");
  const { data, error } = await supabase.from("customers").select("id, name").is("phone", null).ilike("name", like).order("created_at").limit(50);
  if (error) throw new Error("name_check_failed");
  return data.find((c) => sameName(c.name, name)) ?? null;
}

export type CustomerDetailsDTO = { id: string; name: string; phone: string | null; creditLimit: number | null; notes: string | null };

/** What the edit screen changes. */
export async function getCustomerDetails(id: string): Promise<CustomerDetailsDTO | null> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").select("id, name, phone, credit_limit, notes").eq("id", id).maybeSingle();
  if (error) throw new Error("customer_failed");
  return data ? { id: data.id, name: data.name, phone: data.phone, creditLimit: data.credit_limit === null ? null : Number(data.credit_limit), notes: data.notes } : null;
}

/** Owner and managers only (the database refuses anyone else). Every change is kept in the change log. */
export async function updateCustomer(id: string, input: CustomerInput): Promise<CustomerSaveResult> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return { ok: false, code: "generic" };
  const other = input.phone ? await phoneOwner(input.phone, id) : null;
  if (other) return { ok: false, code: "phoneTaken", other };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ name: input.name, phone: input.phone ?? null, credit_limit: input.creditLimit ?? null, notes: input.notes ?? null })
    .eq("id", id)
    .select("id");
  return error || data?.length !== 1 ? { ok: false, code: "generic" } : { ok: true, id };
}

export async function createCustomer(input: CustomerInput): Promise<CustomerSaveResult> {
  const other = input.phone ? await phoneOwner(input.phone) : await nameWithoutPhone(input.name);
  if (other) return { ok: false, code: input.phone ? "phoneTaken" : "sameName", other };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .insert({ name: input.name, phone: input.phone ?? null, credit_limit: input.creditLimit ?? null, notes: input.notes ?? null })
    .select("id")
    .single();
  return error ? { ok: false, code: "generic" } : { ok: true, id: data.id };
}

export async function recordRepayment(input: {
  customerId: string;
  amount: number;
  method: "cash" | "telebirr" | "cbe_birr" | "bank";
  reference?: string;
  clientRef: string;
}): Promise<RepaymentResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_record_repayment", {
    p_customer: input.customerId,
    p_amount: input.amount,
    p_method: input.method,
    // The function has no default here, so "none" must be sent as null; the generated type does not know that.
    p_reference: (input.reference ?? null) as string,
    p_client_ref: input.clientRef,
  });
  if (!error) return { ok: true };
  if (error.message === "over_balance") return { ok: false, code: "overBalance" };
  if (error.message === "customer_not_found") return { ok: false, code: "notFound" };
  return { ok: false, code: "generic" };
}
