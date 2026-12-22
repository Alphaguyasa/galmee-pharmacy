import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import type { Locale } from "@/i18n/config";
import { addisToday, formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr, itemName } from "@/lib/format";
import { periodQuery, resolvePeriod } from "@/lib/report-period";
import { getProfit, type ProfitDTO } from "@/server/dal/profit";
import { getSession } from "@/server/dal/session";

export default async function ProfitPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/reports");
  const period = resolvePeriod(await searchParams, addisToday());
  const [profit, t, tMedicine, tReports, locale] = await Promise.all([
    getProfit(period.from, period.to),
    getTranslations("profit"),
    getTranslations("medicine"),
    getTranslations("reports"),
    getLocale() as Promise<Locale>,
  ]);
  const back = `/reports/period${periodQuery(period)}`;
  const nothing = profit !== null && profit.sold === 0 && profit.losses.length === 0 && profit.returned === 0;

  return (
    <div className="grid max-w-2xl gap-5">
      <div className="grid gap-1">
        <Link href={back} className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {tReports("periodTitle")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="num text-muted-foreground">
          {formatEthiopianDate(period.from, locale, { withEra: false })} – {formatEthiopianDate(period.to, locale)}
        </p>
      </div>
      {profit === null ? (
        <EmptyState icon={CalendarDays} message={t("tooMany")} />
      ) : nothing ? (
        <EmptyState icon={CalendarDays} message={tReports("emptyPeriod")} />
      ) : (
        <>
          <MoneySummaryCard
            tone={profit.earned < 0 ? "owed" : "in"}
            label={t("earned")}
            figure={formatBirr(profit.earned, locale)}
            sub={profit.percent === null ? undefined : t("share", { percent: profit.percent })}
          />
          <div className="grid gap-2">
            <ListSheet>
              <Line title={t("sold")} value={formatBirr(profit.sold, locale)} />
              {profit.soldUnknownCost > 0 ? (
                <Line title={t("unknownCost")} sub={t("unknownHint")} value={formatBirr(profit.soldUnknownCost, locale)} />
              ) : null}
              <Line title={t("cost")} value={formatBirr(profit.cost, locale)} />
            </ListSheet>
            <p className="text-sm text-muted-foreground">{t("explain")}</p>
          </div>

          <section className="grid gap-2" aria-labelledby="lost">
            <h2 id="lost" className="text-lg font-bold">
              {t("lostTitle")}
            </h2>
            {profit.losses.length === 0 ? (
              <p className="text-muted-foreground">{t("lostNone")}</p>
            ) : (
              <ListSheet>
                {profit.losses.map((l) => (
                  <Line key={l.kind} title={tMedicine(`kinds.${l.kind}`)} value={formatBirr(l.value, locale)} />
                ))}
                {profit.losses.length > 1 ? <Line title={t("lostTotal")} value={formatBirr(profit.lost, locale)} strong /> : null}
              </ListSheet>
            )}
            {profit.returned > 0 ? (
              <p className="num text-sm text-muted-foreground">{t("returned", { amount: formatBirr(profit.returned, locale) })}</p>
            ) : null}
          </section>

          <Medicines id="at-loss" title={t("atLoss")} rows={profit.atLoss} locale={locale} soldText={(amount) => t("soldFor", { amount })} loss />
          <Medicines id="best" title={t("best")} rows={profit.best} locale={locale} soldText={(amount) => t("soldFor", { amount })} />
        </>
      )}
    </div>
  );
}

function Line({ title, sub, value, strong }: { title: string; sub?: string; value: string; strong?: boolean }) {
  return (
    <ListRow
      title={title}
      sub={sub}
      className="items-center"
      right={<span className={strong ? "num text-lg font-bold" : "num font-semibold"}>{value}</span>}
    />
  );
}

function Medicines({
  id,
  title,
  rows,
  locale,
  soldText,
  loss,
}: {
  id: string;
  title: string;
  rows: ProfitDTO["best"];
  locale: Locale;
  soldText: (amount: string) => string;
  loss?: boolean;
}) {
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-2" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      <ListSheet>
        {rows.map((r) => (
          <ListRow
            key={r.itemId}
            href={`/stock/${r.itemId}`}
            prefetch={false}
            title={itemName(r.names, locale)}
            sub={<span className="num">{soldText(formatBirr(r.sold, locale))}</span>}
            right={<span className={loss ? "num font-semibold text-urgent" : "num font-semibold text-money-in"}>{formatBirr(r.earned, locale)}</span>}
          />
        ))}
      </ListSheet>
    </section>
  );
}
