import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr, formatQty, itemName } from "@/lib/format";
import { SLOW_DAYS } from "@/lib/slow-stock";
import { cn } from "@/lib/utils";
import { getSession } from "@/server/dal/session";
import { getSlowStock } from "@/server/dal/shelf";

const searchSchema = z.object({ days: z.coerce.number().pipe(z.union(SLOW_DAYS.map((d) => z.literal(d)))).catch(60) });

export default async function SlowStockPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const { days } = searchSchema.parse(await searchParams);
  const [{ rows, total }, t, tStock, locale] = await Promise.all([
    getSlowStock(days),
    getTranslations("slowStock"),
    getTranslations("stock"),
    getLocale() as Promise<Locale>,
  ]);
  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);

  return (
    <div className="grid max-w-2xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {tStock("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <nav aria-label={t("rangeLabel")} className="grid grid-cols-3 gap-1 rounded-md border bg-card p-1">
        {SLOW_DAYS.map((d) => (
          <Link
            key={d}
            href={d === 60 ? "/stock/slow" : `/stock/slow?days=${d}`}
            aria-current={d === days ? "page" : undefined}
            className={cn(
              "num flex h-11 items-center justify-center rounded text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
              d === days ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {t("days", { days: d })}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState icon={CheckCircle2} message={t("none", { days })} />
      ) : (
        <>
          <MoneySummaryCard tone="warn" label={t("total")} figure={formatBirr(total, locale)} sub={t("count", { count: rows.length })} />
          <ListSheet>
            {rows.map((r) => (
              <ListRow
                key={r.id}
                href={`/stock/${r.id}`}
                prefetch={false}
                title={itemName(r.names, locale)}
                sub={
                  <>
                    <span className="num">{t(r.lastSoldDay ? "idle" : "never", { days: r.idleDays })}</span>
                    {r.nextExpiry ? <span className="num">{t("expires", { date: formatEthiopianDate(r.nextExpiry, locale) })}</span> : null}
                  </>
                }
                right={
                  <>
                    <span className="num font-semibold">{formatBirr(r.value, locale)}</span>
                    <span className="num text-sm text-muted-foreground">
                      {tStock("qty", { qty: formatQty(r.qty), unit: unitLabel(r.unit) })}
                    </span>
                  </>
                }
              />
            ))}
          </ListSheet>
        </>
      )}
    </div>
  );
}
