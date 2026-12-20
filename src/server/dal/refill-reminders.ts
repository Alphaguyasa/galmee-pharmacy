import "server-only";
import { type RefillErrorCode, REMINDER_GAP_DAYS, type ReminderState, refillErrorCode, reminderKey } from "@/lib/refill-reminder";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

const OFF: ReminderState = { enabled: false, consented: new Set(), recent: new Set() };

/**
 * Which of these customers said yes to reminders, and which customer + medicine pairs got one in the last
 * 7 days. Returns `enabled: false` while the reminder tables are not in the database, so the screen hides
 * the controls instead of showing buttons that cannot work.
 */
export async function getReminderState(customerIds: string[], now: Date = new Date()): Promise<ReminderState> {
  await getSession();
  const supabase = await createClient();
  const ids = [...new Set(customerIds)];
  const since = new Date(now.getTime() - REMINDER_GAP_DAYS * 86_400_000).toISOString();
  const [consents, sent] = await Promise.all([
    supabase.from("ph_refill_consents").select("customer_id").is("withdrawn_at", null).in("customer_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    supabase.from("ph_refill_reminders").select("customer_id, item_id").gte("created_at", since).in("customer_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  if (consents.error || sent.error) return OFF;
  return {
    enabled: true,
    consented: new Set(consents.data.map((r) => r.customer_id)),
    recent: new Set(sent.data.map((r) => reminderKey(r.customer_id, r.item_id))),
  };
}

export type ReminderResult = { ok: true; channel?: "telegram" | "sms" } | { ok: false; code: RefillErrorCode };

/** Records the customer's yes (on) or stop (off). Any member of the business may record it. */
export async function setRefillConsent(customerId: string, on: boolean): Promise<ReminderResult> {
  await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_set_refill_consent", { p_customer: customerId, p_on: on });
  return error ? { ok: false, code: refillErrorCode(error.message, error.code) } : { ok: true };
}

/** Queues one reminder; the database checks consent, the 7-day gap, the medicine name and the contact. */
export async function queueRefillReminder(customerId: string, itemId: string, body: string): Promise<ReminderResult> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_queue_refill_reminder", { p_customer: customerId, p_item: itemId, p_body: body });
  if (error) return { ok: false, code: refillErrorCode(error.message, error.code) };
  const channel = (data as { channel?: unknown } | null)?.channel;
  return { ok: true, channel: channel === "telegram" || channel === "sms" ? channel : undefined };
}

/** Customer and medicine names for composing the message, read from this business's own rows. */
export async function reminderNames(customerId: string, itemId: string) {
  const session = await getSession();
  const supabase = await createClient();
  const [c, i] = await Promise.all([
    supabase.from("customers").select("name").eq("id", customerId).maybeSingle(),
    supabase.from("items").select("name_en, name_am, name_om").eq("id", itemId).maybeSingle(),
  ]);
  if (c.error || i.error || !c.data || !i.data) return null;
  return { customer: c.data.name, item: { en: i.data.name_en, am: i.data.name_am, om: i.data.name_om }, pharmacy: session.tenant.name };
}
