import "server-only";
import { FIND_DAYS, FIND_LIMIT, mergeSales, type SaleQuery } from "@/lib/find-sale";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

export type FoundSaleDTO = {
  id: string;
  at: string;
  total: number;
  receiptNo: string | null;
  customer: string | null;
  /** The medicines the search was for (all of them when it was for a customer). */
  lines: { names: { en: string; am: string | null; om: string | null }; qty: number }[];
};

/** The sale with this receipt number, or null. */
export async function findByReceipt(receiptNo: string): Promise<string | null> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("ph_sale_receipts").select("sale_id").eq("receipt_no", receiptNo).maybeSingle();
  if (error) throw new Error("find_sale_failed");
  return data?.sale_id ?? null;
}

const FIELDS = "id, created_at, total, customers(name), ph_sale_receipts(receipt_no), sale_lines!inner(qty, item_id, items(name_en, name_am, name_om))";

/** Sales of the last months of a medicine, or to a customer, whose name holds the words. */
export async function findByWords(q: Extract<SaleQuery, { kind: "words" }>): Promise<{ sales: FoundSaleDTO[]; more: boolean }> {
  await getSession();
  const supabase = await createClient();
  // Quoted below, so commas and brackets in a name stay part of it; quotes and wildcards were already dropped.
  const like = `%${q.words}%`;
  const since = new Date(Date.now() - FIND_DAYS * 24 * 3600 * 1000).toISOString();
  // Medicines no longer sold are searched too: the receipt in the customer's hand may be old.
  const [items, customers] = await Promise.all([
    supabase.from("items").select("id").or(["name_en", "name_am", "name_om"].map((c) => `${c}.ilike."${like}"`).join(",")).order("id").limit(100),
    supabase.from("customers").select("id").ilike("name", like).order("id").limit(100),
  ]);
  if (items.error || customers.error) throw new Error("find_sale_failed");
  const base = () => supabase.from("sales").select(FIELDS).gte("created_at", since).order("created_at", { ascending: false }).order("id").limit(FIND_LIMIT + 1);
  const [ofItem, ofCustomer] = await Promise.all([
    items.data.length ? base().in("sale_lines.item_id", items.data.map((i) => i.id)) : null,
    customers.data.length ? base().in("customer_id", customers.data.map((c) => c.id)) : null,
  ]);
  if (ofItem?.error || ofCustomer?.error) throw new Error("find_sale_failed");
  const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
  return mergeSales(
    [ofItem?.data ?? [], ofCustomer?.data ?? []].map((rows) =>
      rows.map((s) => ({
        id: s.id,
        at: s.created_at,
        total: Number(s.total),
        receiptNo: one(s.ph_sale_receipts)?.receipt_no ?? null,
        customer: s.customers?.name ?? null,
        lines: s.sale_lines.map((l) => ({
          names: { en: l.items?.name_en ?? "", am: l.items?.name_am ?? null, om: l.items?.name_om ?? null },
          qty: Number(l.qty),
        })),
      })),
    ),
  );
}
