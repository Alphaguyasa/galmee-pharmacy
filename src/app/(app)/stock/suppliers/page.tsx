import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import type { Locale } from "@/i18n/config";
import { addisToday, ethiopianMonthRange, formatEthiopianDate, shiftIsoDay } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import { summarizeBySupplier } from "@/lib/supplier-history";
import { dueState, SOON_DAYS, supplierTotals } from "@/lib/supplier-book";
import { SupplierList } from "@/components/stock/supplier-list";
import { listAllSuppliers, listHistoryOrders } from "@/server/dal/purchasing";
import { listSupplierBalances } from "@/server/dal/supplier-debts";
import { getSession } from "@/server/dal/session";

export default async function SuppliersPage() {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const [suppliers, orders, t, th, locale, balances, td] = await Promise.all([
    listAllSuppliers(),
    listHistoryOrders(),
    getTranslations("suppliers"),
    getTranslations("supplierHistory"),
    getLocale() as Promise<Locale>,
    listSupplierBalances(),
    getTranslations("supplierDebts"),
  ]);
  const today = addisToday();
  const summaries = summarizeBySupplier(orders, today, ethiopianMonthRange(today));
  const withOrders = suppliers
    .filter((s) => (summaries.get(s.id)?.orders ?? 0) > 0)
    .sort((a, b) => (summaries.get(b.id)?.spentThisMonth ?? 0) - (summaries.get(a.id)?.spentThisMonth ?? 0) || a.name.localeCompare(b.name));

  const totals = balances ? supplierTotals(balances) : null;
  const open = (balances ?? []).filter((s) => s.balance !== 0);
  const soon = shiftIsoDay(today, SOON_DAYS);

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      {totals && open.length > 0 ? (
        <section aria-labelledby="owed-heading" className="grid gap-3">
          <MoneySummaryCard
            tone={totals.owed > 0 ? "owed" : "band"}
            label={td("title")}
            figure={formatBirr(totals.owed, locale)}
            sub={[td("owedTo", { count: totals.owedTo }), totals.ahead > 0 ? td("aheadTotal", { amount: formatBirr(totals.ahead, locale) }) : null].filter(Boolean).join(" · ")}
          />
          <h2 id="owed-heading" className="text-lg font-bold">
            {td("owedList")}
          </h2>
          <ListSheet>
            {open.map((s) => {
              const state = dueState(s.balance, s.nextDue, today, soon);
              return (
                <ListRow
                  key={s.id}
                  href={`/stock/suppliers/${s.id}`}
                  title={s.name}
                  sub={
                    state && s.nextDue ? (
                      <span className={state === "late" ? "font-bold text-owed" : state === "soon" ? "font-bold text-warn" : undefined}>
                        {td(state === "late" ? "late" : "payBy", { date: formatEthiopianDate(s.nextDue, locale) })}
                      </span>
                    ) : s.balance > 0 && s.openSince ? (
                      td("since", { date: formatEthiopianDate(s.openSince, locale) })
                    ) : undefined
                  }
                  right={
                    <span className={`num font-bold ${s.balance > 0 ? "text-owed" : ""}`}>
                      {s.balance < 0 ? td("ahead", { amount: formatBirr(-s.balance, locale) }) : formatBirr(s.balance, locale)}
                    </span>
                  }
                />
              );
            })}
          </ListSheet>
        </section>
      ) : null}
      {withOrders.length > 0 ? (
        <section aria-labelledby="history-heading" className="grid gap-2">
          <h2 id="history-heading" className="text-lg font-bold">
            {th("heading")}
          </h2>
          <ListSheet>
            {withOrders.map((s) => {
              const sum = summaries.get(s.id)!;
              return (
                <ListRow
                  key={s.id}
                  href={`/stock/suppliers/${s.id}`}
                  title={s.name}
                  sub={
                    <span className="num">
                      {th("rowOrders", { count: sum.orders })}
                      {sum.late > 0 ? ` · ${th("rowLate", { count: sum.late })}` : ""}
                      {sum.short > 0 ? ` · ${th("rowShort", { count: sum.short })}` : ""}
                    </span>
                  }
                  right={
                    <span className="grid justify-items-end">
                      <span className="num font-semibold">{formatBirr(sum.spentThisMonth, locale)}</span>
                      <span className="text-xs text-muted-foreground">{th("thisMonth")}</span>
                    </span>
                  }
                />
              );
            })}
          </ListSheet>
        </section>
      ) : null}
      <SupplierList initial={suppliers} />
    </div>
  );
}
