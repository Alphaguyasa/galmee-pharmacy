import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PriceRow } from "@/components/stock/price-row";
import type { Locale } from "@/i18n/config";
import { itemName } from "@/lib/format";
import { getSession } from "@/server/dal/session";
import { getPriceCheck } from "@/server/dal/shelf";

export default async function PriceCheckPage() {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const [{ problems, markup }, t, tStock, locale] = await Promise.all([
    getPriceCheck(),
    getTranslations("priceCheck"),
    getTranslations("stock"),
    getLocale() as Promise<Locale>,
  ]);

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
      {problems.length === 0 ? (
        <EmptyState icon={CheckCircle2} message={t("none")} />
      ) : (
        <>
          <div className="grid gap-1">
            <p className="num font-semibold">{t("found", { count: problems.length })}</p>
            {markup !== null ? (
              <p className="num text-sm text-muted-foreground">{t("usual", { percent: Math.round(markup * 100) })}</p>
            ) : null}
          </div>
          <ul className="divide-y rounded-md border bg-card">
            {problems.map((p) => (
              <PriceRow key={p.id} id={p.id} name={itemName(p.names, locale)} price={p.price} cost={p.cost} suggested={p.suggested} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
