import type { Locale } from "@/i18n/config";
import { formatEthDay } from "@/lib/galmee/eth-calendar";
import { shareAmount } from "@/lib/galmee/balance-share";

/** Messages the pharmacy sends to its customers from its own phone. No text ever names a medicine: phones are shared at home. */

export type Owing = { id: string; name: string; phone: string | null; balance: number; oldestDebtAt: string | null };

export const LATE_DAYS = 30;

const DAY = 86_400_000;
const dayOf = (iso: string) => new Date(Date.parse(iso) + 3 * 3_600_000).toISOString().slice(0, 10);

/** Whole days since the oldest unpaid credit, by the calendar in Addis Ababa; 0 when unknown. */
export const owingDays = (c: Owing, today: string): number => (c.oldestDebtAt ? Math.max(0, Math.round((Date.parse(today) - Date.parse(dayOf(c.oldestDebtAt))) / DAY)) : 0);

/** Who owes for a month or longer first, then the others; the oldest credit first in both. */
export function byAge(customers: readonly Owing[], today: string): { late: Owing[]; recent: Owing[] } {
  const sorted = customers.filter((c) => c.balance > 0).sort((a, b) => owingDays(b, today) - owingDays(a, today) || b.balance - a.balance);
  return { late: sorted.filter((c) => owingDays(c, today) >= LATE_DAYS), recent: sorted.filter((c) => owingDays(c, today) < LATE_DAYS) };
}

/** The Monday of the week: a customer is asked at most once a week before the list shows them as not yet sent. */
export const weekOf = (today: string): string => new Date(Date.parse(today) - ((new Date(today).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);

const clip = (s: string, n: number) => (s.trim().length > n ? `${s.trim().slice(0, n - 1)}…` : s.trim());

const OWING: Record<Locale, (p: { shop: string; name: string; amount: string; since: string | null }) => string> = {
  en: (p) => `${p.shop}: Hello ${p.name}, your balance with us is ${p.amount} birr${p.since ? `, since ${p.since}` : ""}. Please pay when you can, or call us if something is not right. Thank you.`,
  am: (p) => `${p.shop}፦ ሰላም ${p.name}፣ ${p.since ? `ከ${p.since} ጀምሮ ` : ""}ያለብዎት ዱቤ ${p.amount} ብር ነው። ሲመችዎ እንዲከፍሉን እንጠይቃለን፤ ልክ ያልሆነ ነገር ካለ ይደውሉልን። እናመሰግናለን።`,
  om: (p) => `${p.shop}: Akkam ${p.name}, liqiin keessan birrii ${p.amount} dha${p.since ? `, ${p.since} irraa eegalee` : ""}. Yeroo isinii mijatutti nuuf kaffalaa; wanti sirrii hin taane yoo jiraate nuuf bilbilaa. Galatoomaa.`,
};

export function owingText(lang: Locale, shop: string, c: Owing): string {
  return OWING[lang]({ shop: clip(shop, 60), name: clip(c.name, 40), amount: shareAmount(c.balance), since: c.oldestDebtAt ? formatEthDay(dayOf(c.oldestDebtAt), lang, false) : null });
}

const REFILL: Record<Locale, (shop: string, name: string) => string> = {
  en: (shop, name) => `${shop}: Hello ${name}, it is about time for your next visit to us. We are expecting you. To stop these messages, tell us at the pharmacy.`,
  am: (shop, name) => `${shop}፦ ሰላም ${name}፣ ወደ እኛ የሚመጡበት ጊዜ ደርሷል። እንጠብቅዎታለን። እነዚህን መልእክቶች ለማቆም ፋርማሲው ላይ ይንገሩን።`,
  om: (shop, name) => `${shop}: Akkam ${name}, yeroon itti gara keenya dhuftan ga'eera. Isin eeggachaa jirra. Ergaa kana dhaabuuf faarmaasii irratti nutti himaa.`,
};

export const refillVisitText = (lang: Locale, shop: string, name: string): string => REFILL[lang](clip(shop, 60), clip(name, 40));

export type SaleMessage = { shop: string; receiptNo: string | null; at: string; total: number; paid: number; balance: number | null };
const SALE: Record<Locale, { receipt: string; total: string; paid: string; credit: string; balance: string; thanks: string; birr: (a: string) => string }> = {
  en: { receipt: "Receipt", total: "Total", paid: "Paid", credit: "On credit", balance: "You owe us in all", thanks: "Thank you.", birr: (a) => `${a} birr` },
  am: { receipt: "ደረሰኝ", total: "ጠቅላላ", paid: "የተከፈለ", credit: "በዱቤ", balance: "በአጠቃላይ ያለብዎት", thanks: "እናመሰግናለን።", birr: (a) => `${a} ብር` },
  om: { receipt: "Nagahee", total: "Waliigala", paid: "Kan kaffalame", credit: "Liqiin", balance: "Walumaa galatti liqii keessan", thanks: "Galatoomaa.", birr: (a) => `birrii ${a}` },
};

/** The sale in a few lines, without what was bought. The balance is only said when something is owed. */
export function saleText(lang: Locale, s: SaleMessage): string {
  const w = SALE[lang];
  const birr = (n: number) => w.birr(shareAmount(n));
  const credit = Math.round((s.total - s.paid) * 100) / 100;
  return [
    clip(s.shop, 60),
    [s.receiptNo ? `${w.receipt} ${s.receiptNo}` : w.receipt, formatEthDay(dayOf(s.at), lang, false)].join(", "),
    `${w.total}: ${birr(s.total)}`,
    ...(credit > 0 ? [`${w.paid}: ${birr(s.paid)}`, `${w.credit}: ${birr(credit)}`] : []),
    ...(s.balance !== null && s.balance > 0 ? [`${w.balance}: ${birr(s.balance)}`] : []),
    w.thanks,
  ].join("\n");
}
