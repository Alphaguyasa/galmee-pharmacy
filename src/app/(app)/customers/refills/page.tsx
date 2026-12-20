import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Phone, Repeat } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { itemName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RefillReminderControl } from "@/components/refill-reminder-control";
import { reminderKey } from "@/lib/refill-reminder";
import { getReminderState } from "@/server/dal/refill-reminders";
import { getRefillsDue } from "@/server/dal/refills";

export default async function RefillsPage() {
  const [{ rows, capped }, t, locale] = await Promise.all([
    getRefillsDue(),
    getTranslations("refills"),
    getLocale() as Promise<Locale>,
  ]);
  const reminders = await getReminderState(rows.map((r) => r.customerId));

  return (
    <div className="grid max-w-2xl gap-5">
      <div className="grid gap-2">
        <Link href="/customers" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t(reminders.enabled ? "introWithReminders" : "intro")}</p>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={Repeat} message={t("empty")} />
      ) : (
        <ul className="divide-y rounded-lg border bg-card px-4">
          {rows.map((r) => (
            <li key={`${r.customerId}:${r.itemId}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-44">
                <Link href={`/customers/${r.customerId}`} className="block font-semibold break-words hover:underline">
                  {r.customerName}
                </Link>
                <p className="break-words">{itemName(r.names, locale)}</p>
                <p className="text-xs text-muted-foreground">
                  {t("every", { days: r.everyDays, times: r.times })} · {t("last", { date: formatEthiopianDate(r.lastDay, locale) })}
                </p>
                <p className={cn("text-sm font-semibold", r.inDays < 0 ? "text-red-700 dark:text-red-300" : "text-amber-800 dark:text-amber-300")}>
                  {r.inDays < 0 ? t("late", { count: -r.inDays }) : r.inDays === 0 ? t("today") : t("dueIn", { count: r.inDays })}
                </p>
              </div>
              {r.phone ? (
                <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className={cn(buttonVariants({ variant: "outline" }), "h-11")} aria-label={t("callFor", { name: r.customerName })}>
                  <Phone className="size-4" aria-hidden />
                  {t("call")}
                </a>
              ) : null}
              {reminders.enabled ? (
                <RefillReminderControl
                  customerId={r.customerId}
                  itemId={r.itemId}
                  customerName={r.customerName}
                  consented={reminders.consented.has(r.customerId)}
                  recent={reminders.recent.has(reminderKey(r.customerId, r.itemId))}
                  hasContact={r.onTelegram || /^\+?\d{9,15}$/.test((r.phone ?? "").replace(/[\s-]/g, ""))}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {capped ? <p className="text-xs text-muted-foreground">{t("capped")}</p> : null}
    </div>
  );
}
