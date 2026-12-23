import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, MessageSquareText } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PhoneMessages } from "@/components/galmee/phone-messages";
import type { Locale } from "@/i18n/config";
import { byAge, owingDays, owingText, refillVisitText, weekOf, type Owing } from "@/lib/customer-messages";
import { addisToday } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import type { PhoneMessage } from "@/lib/galmee/phone-messages";
import { reminderKey } from "@/lib/refill-reminder";
import { listOwing } from "@/server/dal/customers";
import { getReminderState } from "@/server/dal/refill-reminders";
import { getRefillsDue } from "@/server/dal/refills";
import { getSession } from "@/server/dal/session";

/** Reminders written and ready, sent from the pharmacy's own phone one tap at a time. */
export default async function CustomerMessagesPage() {
  const today = addisToday();
  const [{ tenant, userId }, owing, refills, t, locale] = await Promise.all([getSession(), listOwing(), getRefillsDue().catch(() => ({ rows: [] })), getTranslations("customerMessages"), getLocale() as Promise<Locale>]);
  const reminders = await getReminderState(refills.rows.map((r) => r.customerId));
  const { late, recent } = byAge(owing.rows, today);
  const week = weekOf(today);

  const row = (c: Owing): PhoneMessage => ({
    // Another amount or a new week is another message.
    key: `owing:${c.id}:${c.balance}:${week}`,
    name: c.name,
    detail: t("detail", { amount: formatBirr(c.balance, locale), days: owingDays(c, today) }),
    phone: c.phone,
    text: owingText(locale, tenant.name, c),
  });
  // Only who said yes; who has Telegram is reminded there, and who heard from us this week is left alone. One message each.
  const visits = new Map<string, PhoneMessage>();
  for (const r of refills.rows) {
    if (!reminders.consented.has(r.customerId) || r.onTelegram || reminders.recent.has(reminderKey(r.customerId, r.itemId)) || visits.has(r.customerId)) continue;
    visits.set(r.customerId, { key: `visit:${r.customerId}:${r.dueDay}`, name: r.customerName, detail: t("refillDetail"), phone: r.phone, text: refillVisitText(locale, tenant.name, r.customerName) });
  }
  const groups = [
    { title: t("late"), rows: late.map(row) },
    { title: t("recent"), rows: recent.map(row) },
    { title: t("refills"), rows: [...visits.values()] },
  ].filter((g) => g.rows.length > 0);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href="/customers" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      </div>
      {groups.length === 0 ? <EmptyState icon={MessageSquareText} message={t("empty")} /> : <PhoneMessages groups={groups} scope={`pharmacy:${tenant.id}:${userId}`} today={today} lang={locale} />}
      {visits.size > 0 ? <p className="text-sm text-muted-foreground">{t("noRefillName")}</p> : null}
      {owing.capped ? <p className="text-sm text-muted-foreground">{t("capped")}</p> : null}
    </div>
  );
}
