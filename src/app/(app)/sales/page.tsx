import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ReceiptText, Search } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { FIND_DAYS, FIND_LIMIT, readSaleQuery } from "@/lib/find-sale";
import { formatAddisTime, formatBirr, formatQty, itemName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { findByReceipt, findByWords } from "@/server/dal/find-sale";
import { getSession } from "@/server/dal/session";

/** Somebody stands at the counter with a receipt, or without one: find the sale to reprint it or take it back. */
export default async function FindSalePage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  await getSession();
  const typed = (await searchParams).q;
  const q = readSaleQuery(typed);
  const saleId = q?.kind === "number" ? await findByReceipt(q.receiptNo) : null;
  if (saleId) redirect(`/sales/${saleId}`);
  const [found, t, tReports, locale] = await Promise.all([
    q?.kind === "words" ? findByWords(q) : null,
    getTranslations("findSale"),
    getTranslations("reports"),
    getLocale() as Promise<Locale>,
  ]);

  return (
    <div className="grid max-w-2xl gap-5">
      <div className="grid gap-2">
        <Link href="/reports" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          {tReports("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      </div>

      <form action="/sales" role="search" className="grid gap-2">
        <label htmlFor="q" className="font-semibold">{t("label")}</label>
        <div className="flex gap-2">
          <Input id="q" name="q" type="search" defaultValue={typeof typed === "string" ? typed.slice(0, 60) : ""} maxLength={60} required autoComplete="off" spellCheck={false} aria-describedby="q-hint" />
          <button type="submit" aria-label={t("find")} className={cn(buttonVariants({ size: "lg" }), "shrink-0")}>
            <Search className="size-5" aria-hidden />
          </button>
        </div>
        <p id="q-hint" className="text-sm text-muted-foreground">{t("hint", { days: FIND_DAYS })}</p>
      </form>

      {q?.kind === "number" ? (
        <EmptyState icon={ReceiptText} message={t("noNumber", { number: q.receiptNo })} />
      ) : !found ? null : found.sales.length === 0 ? (
        <EmptyState icon={ReceiptText} message={t("none", { days: FIND_DAYS })} />
      ) : (
        <section aria-label={t("results")} className="grid gap-2">
          {found.more ? <p className="num text-sm text-muted-foreground">{t("more", { count: FIND_LIMIT })}</p> : null}
          <ListSheet>
            {found.sales.map((s) => (
              <ListRow
                key={s.id}
                href={`/sales/${s.id}`}
                prefetch={false}
                title={
                  <span className="num">
                    {formatEthiopianDate(s.at, locale)}, {formatAddisTime(s.at, locale)}
                  </span>
                }
                sub={
                  <>
                    <span className="line-clamp-2 break-words">{s.lines.map((l) => `${itemName(l.names, locale)} × ${formatQty(l.qty)}`).join(", ")}</span>
                    <span className="num">{[s.receiptNo ?? tReports("saleNoNumber"), s.customer].filter(Boolean).join(" · ")}</span>
                  </>
                }
                right={<span className="num font-bold">{formatBirr(s.total, locale)}</span>}
              />
            ))}
          </ListSheet>
        </section>
      )}
    </div>
  );
}
