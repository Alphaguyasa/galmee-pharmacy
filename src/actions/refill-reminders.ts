"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { isLocale } from "@/i18n/config";
import { itemName } from "@/lib/format";
import { refillMessage } from "@/lib/refill-reminder";
import { queueRefillReminder, reminderNames, type ReminderResult, setRefillConsent } from "@/server/dal/refill-reminders";

const pairSchema = z.object({ customerId: z.uuid(), itemId: z.uuid() });
const consentSchema = z.object({ customerId: z.uuid(), on: z.boolean() });

/** The text the customer would get, shown before sending (composed on the server from stored names). */
export async function previewRefillReminder(input: unknown): Promise<string | null> {
  const parsed = pairSchema.safeParse(input);
  if (!parsed.success) return null;
  const names = await reminderNames(parsed.data.customerId, parsed.data.itemId);
  if (!names) return null;
  const l = await getLocale();
  const lang = isLocale(l) ? l : "am";
  return refillMessage(lang, { customer: names.customer, item: itemName(names.item, lang), pharmacy: names.pharmacy });
}

/** Sends the same text as the preview: it is composed again here, never taken from the browser. */
export async function sendRefillReminder(input: unknown): Promise<ReminderResult> {
  const parsed = pairSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "not_found" };
  const body = await previewRefillReminder(parsed.data);
  if (!body) return { ok: false, code: "not_found" };
  const result = await queueRefillReminder(parsed.data.customerId, parsed.data.itemId, body);
  if (result.ok) revalidatePath("/customers/refills");
  return result;
}

/** Records the customer's own answer: yes to reminders, or stop. */
export async function recordRefillConsent(input: unknown): Promise<ReminderResult> {
  const parsed = consentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "not_found" };
  const result = await setRefillConsent(parsed.data.customerId, parsed.data.on);
  if (result.ok) {
    revalidatePath("/customers/refills");
    revalidatePath(`/customers/${parsed.data.customerId}`);
  }
  return result;
}
