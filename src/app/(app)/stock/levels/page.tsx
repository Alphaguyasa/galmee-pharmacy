import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CheckCircle2, CloudOff } from "lucide-react";
import { z } from "zod";
import { EmptyState } from "@/components/galmee/empty-state";
import { LevelList } from "@/components/stock/level-list";
import type { Locale } from "@/i18n/config";
import { itemName } from "@/lib/format";
import { LEVEL_DAYS } from "@/lib/reorder-levels";
import { cn } from "@/lib/utils";
import { getSession } from "@/server/dal/session";
import { getLevelCheck } from "@/server/dal/shelf";

const searchSchema = z.object({ days: z.coerce.number().pipe(z.union(LEVEL_DAYS.map((d) => z.literal(d)))).catch(14) });

export default async function LevelsPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const { days } = searchSchema.parse(await searchParams);
  const [rows, t, tStock, locale] = await Promise.all([
    getLevelCheck(days),
    getTranslations("levels"),
    getTranslations("stock"),
    getLocale() as Promise<Locale>,
  ]);
  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {tStock("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <div className="grid gap-1.5">
        <p id="levels-days" className="text-sm font-medium">{t("rangeLabel")}</p>
        <nav aria-labelledby="levels-days" className="grid grid-cols-3 gap-1 rounded-md border bg-card p-1">
          {LEVEL_DAYS.map((d) => (
            <Link
              key={d}
              href={d === 14 ? "/stock/levels" : `/stock/levels?days=${d}`}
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
      </div>
      {rows === null ? (
        <EmptyState icon={CloudOff} message={t("unread")} />
      ) : rows.length === 0 ? (
        <EmptyState icon={CheckCircle2} message={t("none")} />
      ) : (
        <LevelList
          key={days}
          rows={rows.map((r) => ({
            id: r.id,
            name: itemName(r.names, locale),
            unit: unitLabel(r.unit),
            level: r.level,
            kind: r.advice.kind,
            suggested: r.advice.suggested,
            perWeek: r.advice.perWeek,
          }))}
        />
      )}
    </div>
  );
}
