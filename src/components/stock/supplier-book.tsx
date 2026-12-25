import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, HandCoins, PackagePlus } from "lucide-react";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate, shiftIsoDay } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import { dueState, SOON_DAYS, supplierBook } from "@/lib/supplier-book";
import { cn } from "@/lib/utils";
import { getSupplierBook, type SupplierBookDTO } from "@/server/dal/supplier-debts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The supplier of a page's address, or "not found" (staff, another business, or no supplier book on this database). */
export async function supplierOr404(id: string): Promise<SupplierBookDTO> {
  return (UUID.test(id) ? await getSupplierBook(id) : null) ?? notFound();
}

/** The frame of the screens under one supplier. */
export async function SupplierScreen({ supplier, title, children }: { supplier: SupplierBookDTO; title: string; children: ReactNode }) {
  const [t, locale] = await Promise.all([getTranslations("supplierDebts"), getLocale() as Promise<Locale>]);
  return (
    <div className="grid max-w-md gap-5">
      <div className="grid gap-1">
        <Link href={`/stock/suppliers/${supplier.id}`} className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold break-words text-primary hover:underline">
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          {supplier.name}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{title}</h1>
        <p>
          {t(supplier.balance < 0 ? "aheadNow" : "owedNow")} <span className="num font-semibold">{formatBirr(Math.abs(supplier.balance), locale)}</span>
        </p>
      </div>
      {children}
    </div>
  );
}

/** What is owed to one supplier, and every line that led there. */
export async function SupplierBook({ book: s, today }: { book: SupplierBookDTO; today: string }) {
  const [t, tMethods, locale] = await Promise.all([getTranslations("supplierDebts"), getTranslations("customers.methods"), getLocale() as Promise<Locale>]);
  const state = dueState(s.balance, s.nextDue, today, shiftIsoDay(today, SOON_DAYS));
  const wide = "h-auto min-h-12 whitespace-normal";
  return (
    <section aria-labelledby="supplier-book" className="grid grid-cols-1 gap-3">
      <MoneySummaryCard
        tone={s.balance > 0 ? "owed" : "band"}
        label={t(s.balance < 0 ? "aheadNow" : "owedNow")}
        figure={formatBirr(Math.abs(s.balance), locale)}
        sub={state && s.nextDue ? t(state === "late" ? "late" : "payBy", { date: formatEthiopianDate(s.nextDue, locale) }) : undefined}
      />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
        <Link href={`/stock/suppliers/${s.id}/entry?kind=payment`} prefetch={false} className={cn(buttonVariants({ size: "lg" }), wide)}>
          <HandCoins aria-hidden />
          {t("payment")}
        </Link>
        <Link href={`/stock/suppliers/${s.id}/entry?kind=bill`} prefetch={false} className={cn(buttonVariants({ size: "lg", variant: "outline" }), wide)}>
          <PackagePlus aria-hidden />
          {t("bill")}
        </Link>
      </div>
      <h2 id="supplier-book" className="text-lg font-bold">
        {t("book")}
      </h2>
      {s.entries.length === 0 ? (
        <p>{t("bookEmpty")}</p>
      ) : (
        <ul className="divide-y rounded-md border bg-card">
          {supplierBook(s.entries).map((e) => {
            const struck = e.after === null;
            return (
              <li key={e.id} className="flex items-start justify-between gap-3 p-3">
                <div className={cn("grid min-w-0 gap-0.5", struck && "text-muted-foreground")}>
                  <p className={cn("font-bold", struck && "line-through")}>{t(e.kind)}</p>
                  <p className="text-sm text-muted-foreground">
                    {[formatEthiopianDate(e.day, locale), e.method && tMethods.has(e.method) ? tMethods(e.method) : null].filter(Boolean).join(" · ")}
                  </p>
                  {e.dueDay && !struck ? <p className="text-sm text-muted-foreground">{t("payBy", { date: formatEthiopianDate(e.dueDay, locale) })}</p> : null}
                  {e.note ? <p className="text-sm break-words">{e.note}</p> : null}
                  {e.voidReason ? (
                    <p className="text-sm break-words">{t("struckOut", { reason: e.voidReason })}</p>
                  ) : (
                    <Link href={`/stock/suppliers/${s.id}/entries/${e.id}`} prefetch={false} className="inline-flex min-h-11 w-fit items-center text-sm text-primary underline underline-offset-4">
                      {t("mistake")}
                      <span className="sr-only"> {formatBirr(e.amount, locale)}</span>
                    </Link>
                  )}
                </div>
                <div className="grid shrink-0 justify-items-end gap-0.5">
                  <span className={cn("num font-bold", struck ? "line-through" : e.kind === "bill" ? "text-owed" : "text-money-in")}>
                    {e.kind === "bill" ? "+" : "−"}
                    {formatBirr(e.amount, locale)}
                  </span>
                  {e.after !== null ? (
                    <span className="num text-sm text-muted-foreground">
                      {e.after < 0 ? t("ahead", { amount: formatBirr(-e.after, locale) }) : t("after", { amount: formatBirr(e.after, locale) })}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
