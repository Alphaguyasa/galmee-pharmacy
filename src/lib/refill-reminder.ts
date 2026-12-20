/**
 * Refill reminder: the message a customer gets when their regular medicine is due, and the
 * mapping of server refusals to screen messages. The text always names the medicine (the
 * server refuses a reminder that does not) and the pharmacy, and says how to stop.
 */
import type { Locale } from "@/i18n/config";

export type RefillErrorCode =
  | "no_consent"
  | "recently_sent"
  | "no_contact"
  | "not_found"
  | "unavailable"
  | "generic";

export type ReminderState = {
  /** False while the reminder tables are not in the database: the controls stay hidden. */
  enabled: boolean;
  consented: Set<string>;
  /** `${customerId}:${itemId}` sent in the last 7 days. */
  recent: Set<string>;
};

export const REMINDER_GAP_DAYS = 7;

const TEXT: Record<Locale, (p: { customer: string; item: string; pharmacy: string }) => string> = {
  en: ({ customer, item, pharmacy }) =>
    `Hello ${customer}, your ${item} from ${pharmacy} is due about now. We have it ready for you. To stop these reminders, tell us at the pharmacy.`,
  am: ({ customer, item, pharmacy }) =>
    `ሰላም ${customer}፣ ከ${pharmacy} የሚወስዱት ${item} ጊዜው ደርሷል። ተዘጋጅቶ ይጠብቅዎታል። እነዚህን ማስታወሻዎች ለማቆም ፋርማሲው ላይ ይንገሩን።`,
  om: ({ customer, item, pharmacy }) =>
    `Akkam ${customer}, ${item} ${pharmacy} irraa fudhattan yeroon isaa ga'eera. Qophaa'ee isin eeggata. Yaadachiisa kana dhaabuuf faarmaasii irratti nutti himaa.`,
};

/** Longest text the server accepts. */
export const REMINDER_MAX = 600;

export function refillMessage(lang: Locale, p: { customer: string; item: string; pharmacy: string }): string {
  const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  // Names are clipped so the whole text stays under the server limit; the item name is never clipped
  // (the server checks that the text contains it), and item names are far shorter than this.
  const text = TEXT[lang]({ customer: clip(p.customer.trim(), 60), item: p.item.trim(), pharmacy: clip(p.pharmacy.trim(), 80) });
  return text.length > REMINDER_MAX ? text.slice(0, REMINDER_MAX) : text;
}

export function refillErrorCode(message: string | null | undefined, code?: string | null): RefillErrorCode {
  const m = message ?? "";
  if (m.includes("no_consent")) return "no_consent";
  if (m.includes("recently_sent")) return "recently_sent";
  if (m.includes("no_contact")) return "no_contact";
  if (m.includes("customer_not_found") || m.includes("item_not_found")) return "not_found";
  // The function or table is not in the database yet.
  if (code === "PGRST202" || code === "PGRST205" || code === "42P01" || code === "42883" || /could not find the (function|table)/i.test(m)) {
    return "unavailable";
  }
  return "generic";
}

export const reminderKey = (customerId: string, itemId: string) => `${customerId}:${itemId}`;
