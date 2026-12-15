import "server-only";
import { addisToday } from "@/lib/ethiopian-date";
import { refillsDue, type Purchase, type RefillDue } from "@/lib/refills";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** Sales to named customers read for the refill list. A pharmacy makes far fewer named sales than this in 200 days. */
const SALES_CAP = 8000;
const LOOKBACK_DAYS = 200;

export type RefillRowDTO = RefillDue & {
  customerName: string;
  phone: string | null;
  names: { en: string; am: string | null; om: string | null };
};

/**
 * Customers whose steady repeat purchase of a medicine is due about now. Reads only this business's sales to named
 * customers (row-level security), works it out in the app; nothing is stored or sent.
 */
export async function getRefillsDue(now: Date = new Date()): Promise<{ rows: RefillRowDTO[]; capped: boolean }> {
  await getSession();
  const supabase = await createClient();
  const today = addisToday(now);
  const since = new Date(Date.parse(`${today}T00:00:00+03:00`) - LOOKBACK_DAYS * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("sales")
    .select("customer_id, created_at, sale_lines(item_id)")
    .not("customer_id", "is", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(SALES_CAP);
  if (error) throw new Error("refills_failed");

  const purchases: Purchase[] = data.flatMap((s) =>
    s.customer_id && s.created_at
      ? s.sale_lines.filter((l) => l.item_id).map((l) => ({ customerId: s.customer_id!, itemId: l.item_id!, day: addisToday(new Date(s.created_at)) }))
      : [],
  );
  const due = refillsDue(purchases, today);
  if (due.length === 0) return { rows: [], capped: data.length >= SALES_CAP };

  const [customers, items] = await Promise.all([
    supabase.from("customers").select("id, name, phone").in("id", [...new Set(due.map((d) => d.customerId))]),
    supabase.from("items").select("id, name_en, name_am, name_om").in("id", [...new Set(due.map((d) => d.itemId))]),
  ]);
  if (customers.error || items.error) throw new Error("refills_names_failed");
  const c = new Map(customers.data.map((r) => [r.id, r]));
  const i = new Map(items.data.map((r) => [r.id, r]));
  const rows = due
    .filter((d) => c.has(d.customerId) && i.has(d.itemId))
    .map((d) => {
      const cu = c.get(d.customerId)!;
      const it = i.get(d.itemId)!;
      return { ...d, customerName: cu.name, phone: cu.phone?.trim() || null, names: { en: it.name_en, am: it.name_am, om: it.name_om } };
    });
  return { rows, capped: data.length >= SALES_CAP };
}
