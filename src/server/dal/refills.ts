import "server-only";
import { addisToday } from "@/lib/ethiopian-date";
import { keptQty } from "@/lib/net-of-returns";
import { refillsDue, steadyRepeats, type Purchase, type RefillDue } from "@/lib/refills";
import { createClient } from "@/lib/supabase/server";
import { readPages } from "@/lib/read-pages";
import { getSession } from "./session";

/** Sales to named customers read for the refill list. A pharmacy makes far fewer named sales than this in 200 days. */
const SALES_CAP = 8000;
const LOOKBACK_DAYS = 200;

export type RefillRowDTO = RefillDue & {
  customerName: string;
  phone: string | null;
  /** The customer has bound Telegram (reminders go there first). */
  onTelegram: boolean;
  names: { en: string; am: string | null; om: string | null };
};

async function readPurchases(now: Date, customerId?: string): Promise<{ purchases: Purchase[]; today: string; capped: boolean }> {
  await getSession();
  const supabase = await createClient();
  const today = addisToday(now);
  const since = new Date(Date.parse(`${today}T00:00:00+03:00`) - LOOKBACK_DAYS * 86_400_000).toISOString();
  const { rows, capped } = await readPages((from, to) => {
    let q = supabase
      .from("sales")
      .select("customer_id, created_at, sale_lines(item_id, qty, ph_sale_return_lines(qty))")
      .not("customer_id", "is", null)
      .gte("created_at", since);
    if (customerId) q = q.eq("customer_id", customerId);
    return q.order("created_at", { ascending: false }).order("id").range(from, to);
  }, SALES_CAP);
  const purchases: Purchase[] = rows.flatMap((s) =>
    s.customer_id && s.created_at
      ? s.sale_lines.filter((l) => l.item_id && keptQty(l) > 0).map((l) => ({ customerId: s.customer_id!, itemId: l.item_id!, day: addisToday(new Date(s.created_at)) }))
      : [],
  );
  return { purchases, today, capped };
}

/** One customer's steady repeat medicines, due or not, soonest due first (customer page). */
export async function getCustomerRepeats(customerId: string, now: Date = new Date()): Promise<(RefillDue & { names: RefillRowDTO["names"] })[]> {
  const { purchases, today } = await readPurchases(now, customerId);
  const repeats = steadyRepeats(purchases, today).slice(0, 10);
  if (repeats.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.from("items").select("id, name_en, name_am, name_om").in("id", repeats.map((r) => r.itemId));
  if (error) return [];
  const i = new Map(data.map((r) => [r.id, r]));
  return repeats.filter((r) => i.has(r.itemId)).map((r) => {
    const it = i.get(r.itemId)!;
    return { ...r, names: { en: it.name_en, am: it.name_am, om: it.name_om } };
  });
}

/**
 * Customers whose steady repeat purchase of a medicine is due about now. Reads only this business's sales to named
 * customers (row-level security), works it out in the app; nothing is stored or sent.
 */
export async function getRefillsDue(now: Date = new Date()): Promise<{ rows: RefillRowDTO[]; capped: boolean }> {
  const { purchases, today, capped } = await readPurchases(now);
  const supabase = await createClient();
  const due = refillsDue(purchases, today);
  if (due.length === 0) return { rows: [], capped };

  const [customers, items] = await Promise.all([
    supabase.from("customers").select("id, name, phone, telegram_chat_id").in("id", [...new Set(due.map((d) => d.customerId))]),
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
      return { ...d, customerName: cu.name, phone: cu.phone?.trim() || null, onTelegram: Boolean(cu.telegram_chat_id?.trim()), names: { en: it.name_en, am: it.name_am, om: it.name_om } };
    });
  return { rows, capped };
}
