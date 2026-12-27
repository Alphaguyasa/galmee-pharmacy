import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { CalendarDays, ChevronLeft, ChevronRight, Download, HandCoins, Printer, ReceiptText } from "lucide-react";
import { CashCount } from "@/components/reports/cash-count";
import { ReportTabs } from "@/components/reports/report-tabs";
import { checkRecentAuth, confirmPassword } from "@/actions/reauth";
import { EmptyState } from "@/components/galmee/empty-state";
import { EthDayField } from "@/components/galmee/eth-day-field";
import { ReauthLink } from "@/components/galmee/reauth-link";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { LateDay } from "@/components/galmee/late-day";
import { UnsentDay } from "@/components/galmee/unsent-day";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { drawerCash, moveStrings, moveTotals } from "@/lib/galmee/cash-moves";
import { addisToday, formatEthiopianDate, isIsoDay, shiftIsoDay } from "@/lib/ethiopian-date";
import { formatAddisTime, formatBirr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listCashMoves } from "@/server/dal/cash-moves";
import { supplierCashPaid } from "@/server/dal/supplier-debts";
import { getSession } from "@/server/dal/session";
import { getClosingByStaff, getCreditOverrides, getDailyClosing, getSalesForDay, type ClosingRowDTO } from "@/server/dal/reports";

// Cash and Telebirr are always listed (the owner looks for them); the rest only when used that day.
const ALWAYS_SHOWN = new Set(["cash", "telebirr"]);

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const today = addisToday();
  const { day } = z
    .object({ day: z.string().refine((d) => isIsoDay(d) && d <= today).catch(today) })
    .parse({ day: today, ...(await searchParams) });

  const [session, closing, sellers, overrides, daySales, cashMoves, supplierCash, t, tFind, tx, locale] = await Promise.all([
    getSession(),
    getDailyClosing(day),
    getClosingByStaff(day),
    getCreditOverrides(day),
    getSalesForDay(day),
    listCashMoves(day, day),
    supplierCashPaid(day, day),
    getTranslations("reports"),
    getTranslations("findSale"),
    getTranslations("export"),
    getLocale() as Promise<Locale>,
  ]);
  const isToday = day === today;
  const s = moveStrings(locale);
  // Staff see only their own moves, so for them the whole drawer cannot be worked out: they get the link alone.
  const moved = moveTotals(session.profile.role === "staff" ? [] : cashMoves);
  const drawer = drawerCash(closing.cashIn, moved);
  const credit = closing.rows.find((r) => r.method === "credit");
  const methodRows = closing.rows.filter(
    (r) => r.method !== "credit" && (ALWAYS_SHOWN.has(r.method) || r.salesCount > 0 || r.salesCollected + r.repayments > 0),
  );
  const nothing = closing.salesCount === 0 && closing.totalIn === 0 && closing.returns.count === 0;
  const dayHref = (d: string) => (d === today ? "/reports" : `/reports?day=${d}`);
  const navLink = cn(buttonVariants({ variant: "outline", size: "lg" }), "shrink-0 px-3");

  return (
    <div className="grid gap-5">
      <div className="grid gap-0.5">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="num text-muted-foreground">
          {isToday ? `${t("today")} · ` : null}
          {formatEthiopianDate(day, locale)}
        </p>
      </div>

      <ReportTabs current="day" />

      <nav aria-label={t("dayLabel")} className="flex items-end gap-2 md:max-w-md">
        <Link href={dayHref(shiftIsoDay(day, -1))} className={navLink} aria-label={t("previousDay")}>
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <p className="num min-w-0 flex-1 self-center text-center font-semibold">{formatEthiopianDate(day, locale)}</p>
        {isToday ? (
          <span aria-hidden className={cn(navLink, "pointer-events-none opacity-40")}>
            <ChevronRight className="size-5" />
          </span>
        ) : (
          <Link href={dayHref(shiftIsoDay(day, 1))} className={navLink} aria-label={t("nextDay")}>
            <ChevronRight className="size-5" aria-hidden />
          </Link>
        )}
      </nav>
      {/* Jump to any day, picked in the Ethiopian calendar. */}
      <form action="/reports" className="grid gap-2 md:max-w-md">
        <EthDayField name="day" label={t("dayLabel")} lang={locale} defaultValue={day} max={today} today={today} />
        <button type="submit" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "justify-self-start")}>
          <CalendarDays className="size-5" aria-hidden />
          {t("show")}
        </button>
      </form>

      <UnsentDay lang={locale} />
      <LateDay lang={locale} day={day} birr={(n) => formatBirr(n, locale)} />
      {/* One figure for the drawer: with moves written down it already takes them off, and says how it was worked out. */}
      <MoneySummaryCard
        tone={drawer < 0 ? "warn" : "in"}
        label={t("cashIn")}
        figure={formatBirr(drawer, locale)}
        sub={
          moved.count === 0 ? (
            `${t("totalIn", { amount: formatBirr(closing.totalIn, locale) })} · ${t("salesCount", { count: closing.salesCount })}`
          ) : (
            <span className="grid grid-cols-1 gap-0.5">
              <span>{s.drawerHow(formatBirr(closing.cashIn, locale), formatBirr(moved.cashIn, locale), formatBirr(moved.cashOut, locale))}</span>
              {drawer < 0 ? <span className="font-semibold">{s.drawerMinus}</span> : null}
              <span>
                {t("totalIn", { amount: formatBirr(closing.totalIn, locale) })} · {t("salesCount", { count: closing.salesCount })}
              </span>
            </span>
          )
        }
      />
      {supplierCash > 0 ? <p className="num rounded-md border border-warn/40 bg-warn/10 p-3 text-sm md:max-w-md">{t("supplierCash", { amount: formatBirr(supplierCash, locale) })}</p> : null}
      <Link href="/money-out" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 justify-self-start whitespace-normal")}>
        <HandCoins className="size-5" aria-hidden />
        {s.link}
      </Link>
      <MoneySummaryCard
        tone={closing.creditGiven > 0 ? "owed" : "band"}
        size="md"
        label={t("creditGiven")}
        figure={formatBirr(closing.creditGiven, locale)}
        sub={t("creditSub", { count: credit?.salesCount ?? 0 })}
      />

      {nothing ? (
        <EmptyState icon={CalendarDays} message={t("empty")} />
      ) : (
        <section aria-labelledby="by-method" className="grid gap-2">
          <h2 id="by-method" className="font-semibold">
            {t("byMethod")}
          </h2>
          <ListSheet>
            {methodRows.map((row) => (
              <MethodRow key={row.method} row={row} t={t} locale={locale} />
            ))}
            {credit ? (
              <ListRow
                title={t("methods.credit")}
                className="items-center"
                sub={<span className="num">{t("salesCount", { count: credit.salesCount })}</span>}
                right={
                  <span className={cn("num font-bold", credit.creditGiven > 0 ? "text-owed" : "text-muted-foreground")}>
                    {formatBirr(credit.creditGiven, locale)}
                  </span>
                }
              />
            ) : null}
          </ListSheet>
        </section>
      )}

      {closing.returns.count > 0 ? (
        <section aria-labelledby="returned" className="grid gap-2">
          <div className="grid gap-0.5">
            <h2 id="returned" className="font-semibold">{t("returnsTitle", { count: closing.returns.count })}</h2>
            <p className="text-sm text-muted-foreground">{t("returnsHint")}</p>
          </div>
          <ListSheet>
            {closing.returnRows.map((r) => (
              <ListRow
                key={`${r.method}-${r.staffName}`}
                title={r.method ? t(`methods.${r.method}`) : t("returnsDebtOnly")}
                className="items-center"
                sub={
                  <>
                    <span>{r.staffName || t("unknownSeller")}</span>
                    {r.offDebt > 0 ? <span className="num">{t("returnsOffDebt", { amount: formatBirr(r.offDebt, locale) })}</span> : null}
                  </>
                }
                right={<span className="num font-bold">{r.moneyBack > 0 ? `−${formatBirr(r.moneyBack, locale)}` : formatBirr(0, locale)}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      {sellers.length > 0 ? (
        <section aria-labelledby="by-seller" className="grid gap-2">
          <h2 id="by-seller" className="font-semibold">
            {t("bySeller")}
          </h2>
          <ListSheet>
            {sellers.map((s) => (
              <ListRow
                key={s.staffId}
                title={s.name || t("unknownSeller")}
                className="items-center"
                sub={
                  <>
                    <span className="num">{t("salesCount", { count: s.salesCount })}</span>
                    <span className="num">
                      {t("sellerLine", {
                        collected: formatBirr(s.collected, locale),
                        credit: formatBirr(s.creditGiven, locale),
                      })}
                    </span>
                  </>
                }
                right={<span className="num font-bold">{formatBirr(s.salesTotal, locale)}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      {overrides.length > 0 ? (
        <section aria-labelledby="over-limit" className="grid gap-2">
          <h2 id="over-limit" className="font-semibold">
            {t("overLimit", { count: overrides.length })}
          </h2>
          <ListSheet>
            {overrides.map((o) => (
              <ListRow
                key={o.saleId}
                title={o.customer || t("unknownCustomer")}
                sub={
                  <>
                    <span className="break-words">{o.reason}</span>
                    <span className="num">
                      {t("overLimitBy", { name: o.by || t("unknownSeller"), time: formatAddisTime(o.at, locale) })}
                    </span>
                  </>
                }
                right={<span className="num font-bold text-owed">{formatBirr(o.amountOver, locale)}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      {daySales.length > 0 ? (
        <section aria-labelledby="day-sales" className="grid gap-2">
          <div className="grid gap-0.5">
            <h2 id="day-sales" className="font-semibold">
              {t("daySales")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("daySalesHint")}</p>
            <Link href="/sales" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              <ReceiptText className="size-4 shrink-0" aria-hidden />
              {tFind("title")}
            </Link>
          </div>
          <ListSheet>
            {daySales.map((s) => (
              <ListRow
                key={s.saleId}
                href={`/sales/${s.saleId}`}
                title={<span className="num">{s.receiptNo ?? t("saleNoNumber")}</span>}
                sub={
                  <span className="num">
                    {formatAddisTime(s.at, locale)} · {t(`methods.${s.method}`)}
                  </span>
                }
                right={<span className="num font-bold">{formatBirr(s.total, locale)}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      {isToday || closing.cashIn > 0 || moved.count > 0 ? <CashCount key={day} expected={Math.max(0, drawer)} /> : null}
      {nothing && moved.count === 0 ? null : (
        <Link href={isToday ? "/reports/closing" : `/reports/closing?day=${day}`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 justify-self-start whitespace-normal")}>
          <Printer className="size-5" aria-hidden />
          {t("slipTitle")}
        </Link>
      )}

      {session.profile.role === "owner" ? (
        <section aria-labelledby="export-all" className="grid gap-2 border-t border-border pt-5 md:max-w-md">
          <h2 id="export-all" className="text-lg font-bold">
            {tx("title")}
          </h2>
          <p className="text-muted-foreground">{tx("hint")}</p>
          <ReauthLink
            href="/reports/export"
            lang={locale}
            check={checkRecentAuth}
            confirm={confirmPassword}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "justify-self-start")}
          >
            <Download aria-hidden />
            {tx("button")}
          </ReauthLink>
        </section>
      ) : null}
    </div>
  );
}

function MethodRow({
  row,
  t,
  locale,
}: {
  row: ClosingRowDTO;
  t: Awaited<ReturnType<typeof getTranslations<"reports">>>;
  locale: Locale;
}) {
  const taken = row.salesCollected + row.repayments;
  return (
    <ListRow
      title={t(`methods.${row.method}`)}
      className="items-center"
      sub={
        <>
          <span className="num">{t("salesCount", { count: row.salesCount })}</span>
          {row.repayments > 0 ? (
            <span className="num">{t("repaymentsLine", { amount: formatBirr(row.repayments, locale) })}</span>
          ) : null}
        </>
      }
      right={
        <span className={cn("num font-bold", taken > 0 ? "text-money-in" : "text-muted-foreground")}>
          {formatBirr(taken, locale)}
        </span>
      }
    />
  );
}
