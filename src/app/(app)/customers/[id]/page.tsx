import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { Pencil, Phone } from "lucide-react";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { RepaymentForm } from "@/components/customers/repayment-form";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getCustomer, getCustomerDetails, getStatement, STATEMENT_ALL, STATEMENT_FIRST } from "@/server/dal/customers";
import { RefillConsentCard } from "@/components/refill-reminder-control";
import { getReminderState } from "@/server/dal/refill-reminders";
import { getCustomerRepeats } from "@/server/dal/refills";
import { itemName } from "@/lib/format";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { balanceShareText } from "@/lib/galmee/balance-share";
import { countsForCustomer, voidStrings } from "@/lib/galmee/repayment-void";
import { getStatementMarks } from "@/server/dal/repayment-voids";
import { getSession } from "@/server/dal/session";

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, unknown>> }) {
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const id = parsed.data;
  const lines = (await searchParams).all === "1" ? STATEMENT_ALL : STATEMENT_FIRST;

  const [customer, details, entries, marks, repeats, reminders, t, tr, locale, session] = await Promise.all([
    getCustomer(id),
    getCustomerDetails(id),
    getStatement(id, lines),
    getStatementMarks(id),
    getCustomerRepeats(id).catch(() => []),
    getReminderState([id]),
    getTranslations("customers"),
    getTranslations("refills"),
    getLocale() as Promise<Locale>,
    getSession(),
  ]);
  if (!customer) notFound();
  const canEdit = session.profile.role === "owner" || session.profile.role === "manager";
  const words = voidStrings(locale);
  const limit = details?.creditLimit ?? null;

  return (
    <div className="grid max-w-2xl gap-5">
      <div className="grid gap-1">
        <Link href="/customers" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold break-words">{customer.name}</h1>
        {customer.phone ? (
          <a href={`tel:${customer.phone}`} className="num flex min-h-12 w-fit items-center gap-2 underline underline-offset-4">
            <Phone className="size-4" aria-hidden />
            {customer.phone}
          </a>
        ) : null}
        {details?.notes ? <p className="break-words whitespace-pre-line text-muted-foreground">{details.notes}</p> : null}
        {canEdit ? (
          <Link href={`/customers/${customer.id}/edit`} className={cn(buttonVariants({ variant: "outline" }), "mt-2 justify-self-start")}>
            <Pencil aria-hidden />
            {t("edit")}
          </Link>
        ) : null}
      </div>

      <MoneySummaryCard
        tone={customer.balance > 0 ? "owed" : "in"}
        label={t("balance")}
        figure={formatBirr(customer.balance, locale)}
        sub={
          limit === null
            ? t("noLimit")
            : limit === 0
              ? t("noCredit")
              : t(customer.balance > limit ? "limitOver" : "limitLeft", { limit: formatBirr(limit, locale), amount: formatBirr(Math.abs(limit - customer.balance), locale) })
        }
      />

      {customer.balance > 0 ? <RepaymentForm customerId={customer.id} balance={customer.balance} /> : null}

      {repeats.length > 0 ? (
        <section aria-labelledby="regular-meds" className="grid gap-2">
          <h2 id="regular-meds" className="font-semibold">{tr("regularTitle")}</h2>
          {reminders.enabled ? (
            <RefillConsentCard customerId={customer.id} customerName={customer.name} consented={reminders.consented.has(customer.id)} />
          ) : null}
          <ul className="divide-y rounded-lg border bg-card px-4">
            {repeats.map((r) => (
              <li key={r.itemId} className="grid gap-0.5 py-3">
                <span className="font-semibold break-words">{itemName(r.names, locale)}</span>
                <span className="text-xs text-muted-foreground">
                  {tr("every", { days: r.everyDays, times: r.times })} · {tr("last", { date: formatEthiopianDate(r.lastDay, locale) })}
                </span>
                <span className={cn("text-sm", r.inDays < 0 ? "font-semibold text-red-700 dark:text-red-300" : r.inDays <= 7 ? "font-semibold text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>
                  {r.inDays < 0 ? tr("late", { count: -r.inDays }) : r.inDays === 0 ? tr("today") : tr("nextOn", { date: formatEthiopianDate(r.dueDay, locale) })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 className="font-semibold">{t("statement")}</h2>
          {entries.length > 0 ? (
            <ShareTextButton
              lang={locale}
              text={balanceShareText({
                lang: locale,
                business: session.tenant.name,
                name: customer.name,
                balance: customer.balance,
                entries: entries.filter((e) => countsForCustomer(marks?.get(e.id))).map((e) => ({ at: e.createdAt, kind: e.type === "debt" ? "debt" : "paid", amount: e.amount })),
              })}
            />
          ) : null}
        </div>
        {entries.length === 0 ? (
          <p className="rounded-md border border-dashed p-5 text-center">{t("noEntries")}</p>
        ) : (
          <ListSheet>
            {entries.map((entry) => {
              const mark = marks?.get(entry.id);
              const undone = mark?.kind === "voided" || mark?.kind === "correction";
              const title = undone ? words[mark.kind] : t(entry.type === "debt" ? "debt" : entry.isReturn ? "returned" : "repayment");
              return (
                <ListRow
                  key={entry.id}
                  title={title}
                  href={canEdit && mark?.kind === "repayment" ? `/customers/${customer.id}/repayments/${mark.paymentId}` : undefined}
                  sub={
                    <>
                      <span className="num">{formatEthiopianDate(entry.createdAt, locale)}</span>
                      {mark?.kind === "correction" ? <span className="break-words">{[mark.reason, mark.by ? words.by(mark.by) : null].filter(Boolean).join(" · ")}</span> : null}
                      {canEdit && mark?.kind === "repayment" ? <span className="underline underline-offset-4">{words.correct}</span> : null}
                    </>
                  }
                  right={
                    <>
                      <span className={cn("num font-bold", undone ? "text-muted-foreground line-through" : entry.type === "debt" ? "text-owed" : "text-money-in")}>
                        {entry.type === "debt" ? "+" : "-"}
                        {formatBirr(entry.amount, locale)}
                      </span>
                      <span className="num text-sm text-muted-foreground">
                        {t("balanceAfter", { amount: formatBirr(entry.balanceAfter, locale) })}
                      </span>
                    </>
                  }
                />
              );
            })}
          </ListSheet>
        )}
        {entries.length < lines ? null : lines === STATEMENT_FIRST ? (
          <Link href={`/customers/${customer.id}?all=1`} scroll={false} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-12 justify-self-start whitespace-normal")}>
            {t("olderEntries")}
          </Link>
        ) : (
          <p className="num text-sm text-muted-foreground">{t("lastEntries", { count: STATEMENT_ALL })}</p>
        )}
      </section>
    </div>
  );
}
