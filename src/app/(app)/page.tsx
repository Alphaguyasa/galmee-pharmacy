import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { CalendarDays, ChevronRight, HandCoins, Send, Users } from "lucide-react";
import { closeDay } from "@/actions/day-close";
import { DayCloseCard } from "@/components/galmee/day-close-card";
import { HolidayAhead } from "@/components/galmee/holiday-ahead";
import { HolidayLastYear } from "@/components/galmee/holiday-last-year";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { ThemeSetting } from "@/components/galmee/theme-setting";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { buildHolidayChecklist, nextHolidayToPlan } from "@/lib/galmee/holiday-checklist";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate, shiftIsoDay } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import { getSession } from "@/server/dal/session";
import { getDayCloseOverview } from "@/server/dal/day-close";
import { getHolidayHistory } from "@/server/dal/holiday-history";
import { getTodaySummary } from "@/server/dal/reports";
import { dueCounts, SOON_DAYS } from "@/lib/supplier-book";
import { listSupplierBalances } from "@/server/dal/supplier-debts";
import { getExpiryTotals } from "@/server/dal/stock";

export default async function HomePage() {
  const addisToday = addisDay();
  const [{ profile, tenant }, totals, today, dayClose, t, tCommon, tStock, tReports, tCustomers, locale, suppliers, tDebts] = await Promise.all([
    getSession(),
    getExpiryTotals(),
    getTodaySummary(),
    getDayCloseOverview(),
    getTranslations("home"),
    getTranslations("common"),
    getTranslations("stock"),
    getTranslations("reports"),
    getTranslations("customers"),
    getLocale() as Promise<Locale>,
    // The home screen still opens when only this could not be read.
    listSupplierBalances().catch(() => null),
    getTranslations("supplierDebts"),
  ]);
  const due = dueCounts(suppliers ?? [], addisToday, shiftIsoDay(addisToday, SOON_DAYS));
  const plan = nextHolidayToPlan(addisToday);
  const history = plan ? await getHolidayHistory(plan.window, locale) : null;
  const checklist =
    plan && history
      ? buildHolidayChecklist({ window: plan.window, today: addisToday, lang: locale, tenantName: tenant.name, rows: history.rows, maxItems: 5 })
      : null;

  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("welcome", { name: profile.fullName })}</h1>
        <p className="flex items-center gap-2 text-muted-foreground">
          <CalendarDays className="size-4" aria-hidden />
          <span className="num">
            {tCommon("today")}: {formatEthiopianDate(new Date(), locale)}
          </span>
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 sm:items-stretch lg:grid-cols-4">
        <MoneySummaryCard
          href="/stock?filter=urgent"
          tone="owed"
          label={t("expiringSoon")}
          figure={formatBirr(totals.value30, locale)}
          sub={tStock("itemsCount", { count: totals.items30 })}
        />
        <MoneySummaryCard
          href="/stock?filter=low"
          tone={totals.itemsLow > 0 ? "warn" : "band"}
          size="md"
          label={t("lowStock")}
          figure={tStock("itemsCount", { count: totals.itemsLow })}
        />
        <MoneySummaryCard
          href="/reports"
          tone="in"
          size="md"
          label={t("salesToday")}
          figure={formatBirr(today.salesTotal, locale)}
          sub={t("salesSub", {
            sales: tReports("salesCount", { count: today.salesCount }),
            amount: formatBirr(today.cashIn, locale),
          })}
        />
        <MoneySummaryCard
          href="/customers"
          tone={today.owed > 0 ? "owed" : "band"}
          size="md"
          label={tCustomers("totalOwed")}
          figure={formatBirr(today.owed, locale)}
        />
      </div>

      {due.late + due.soon > 0 ? (
        <Link href="/stock/suppliers" className={`flex min-h-12 items-center gap-3 rounded-lg border px-4 py-3 font-semibold md:max-w-md ${due.late > 0 ? "border-owed/50 bg-owed/5 text-owed" : "border-border"}`}>
          <HandCoins className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            {[due.late > 0 ? tDebts("homeLate", { count: due.late }) : null, due.soon > 0 ? tDebts("homeSoon", { count: due.soon }) : null].filter(Boolean).join(" · ")}
          </span>
          <ChevronRight className="size-5 shrink-0" aria-hidden />
        </Link>
      ) : null}

      {dayClose ? (
        <DayCloseCard
          today={dayClose.today}
          initial={dayClose.closures}
          since={dayClose.since}
          lang={locale}
          onClose={closeDay}
        />
      ) : null}

      <HolidayAhead today={addisToday} lang={locale} />
      {plan && checklist ? <HolidayLastYear checklist={checklist} window={plan.window} lang={locale} /> : null}

      {profile.role === "owner" || profile.role === "manager" ? (
        <Link
          href="/staff"
          className="flex min-h-12 items-center gap-3 rounded-lg border border-border px-4 py-3 font-semibold md:max-w-md"
        >
          <Users className="size-5 text-muted-foreground" aria-hidden />
          <span className="flex-1">{t("staffLink")}</span>
          <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
        </Link>
      ) : null}
      <Link
        href="/telegram"
        className="flex min-h-12 items-center gap-3 rounded-lg border border-border px-4 py-3 font-semibold md:max-w-md"
      >
        <Send className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">
          {t(profile.role === "owner" || profile.role === "manager" ? "telegramLink" : "telegramLinkStaff")}
        </span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      {/* On a phone the header has no room: the screen theme sits at the end of home (the side bar has it on wide screens). */}
      <ThemeSetting className="md:hidden" />
    </div>
  );
}
