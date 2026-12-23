import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import { z } from "zod";
import { BuyListPrintButton } from "@/components/buy-list/print-button";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { WriteOffButton } from "@/components/stock/write-off-button";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { ETHIOPIAN_MONTHS, addisToday, daysBetween, ethiopianMonthRange, formatEthiopianDate } from "@/lib/ethiopian-date";
import { bySupplier, exchangeMessage, valueOf } from "@/lib/expired-stock";
import { formatBirr, formatQty, itemName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getDatedStock, getRemovedExpired, type ExpiredBatchDTO } from "@/server/dal/expired";
import { getSession } from "@/server/dal/session";

/** Two Ethiopian years back is as far as an inspection asks. */
const MAX_BACK = 26;
const searchSchema = z.object({ m: z.coerce.number().int().min(-MAX_BACK).max(0).catch(0) });

export default async function ExpiredStockPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const { profile, tenant } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const { m } = searchSchema.parse(await searchParams);
  const today = addisToday();
  const month = ethiopianMonthRange(today, m);
  const [{ expired, soon }, removed, t, tStock, locale] = await Promise.all([
    getDatedStock(),
    getRemovedExpired(month.from, month.to),
    getTranslations("expired"),
    getTranslations("stock"),
    getLocale() as Promise<Locale>,
  ]);
  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);
  const qtyText = (qty: number, unit: string) => tStock("qty", { qty: formatQty(qty), unit: unitLabel(unit) });
  const monthName = `${ETHIOPIAN_MONTHS[locale][month.month - 1]} ${month.year}`;
  const byItem = new Map<string, ExpiredBatchDTO[]>();
  for (const b of expired) byItem.set(b.itemId, [...(byItem.get(b.itemId) ?? []), b]);
  const navLink = cn(buttonVariants({ variant: "outline", size: "lg" }), "shrink-0 px-3");

  return (
    <div className="grid max-w-2xl gap-6">
      <div className="grid gap-2 print:hidden">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {tStock("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>

      <section aria-labelledby="expired-now" className="grid gap-3 print:hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="expired-now" className="text-lg font-bold">{t("nowHeading")}</h2>
          {expired.length > 0 ? <p className="num font-semibold text-expiry-red">{t("paid", { amount: formatBirr(valueOf(expired), locale) })}</p> : null}
        </div>
        {expired.length === 0 ? (
          <EmptyState icon={CheckCircle2} message={t("nowEmpty")} />
        ) : (
          <ul className="grid gap-3">
            {[...byItem.values()].map((batches) => {
              const name = itemName(batches[0].names, locale);
              return (
                <li key={batches[0].itemId} className="grid gap-3 rounded-md border bg-card p-3">
                  <Link href={`/stock/${batches[0].itemId}`} className="font-semibold break-words hover:underline">{name}</Link>
                  <ul className="grid gap-1 text-sm">
                    {batches.map((b) => (
                      <li key={b.id} className="flex items-baseline justify-between gap-3">
                        <span>
                          {b.batchNo ? <span className="num">{t("batch", { no: b.batchNo })} · </span> : null}
                          <span className="num text-expiry-red">{t("since", { date: formatEthiopianDate(b.expiryDate, locale) })}</span>
                        </span>
                        <span className="num shrink-0 font-semibold">{qtyText(b.qty, b.unit)}</span>
                      </li>
                    ))}
                  </ul>
                  <WriteOffButton itemId={batches[0].itemId} name={name} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="expired-soon" className="grid gap-3 print:hidden">
        <h2 id="expired-soon" className="text-lg font-bold">{t("soonHeading")}</h2>
        {soon.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("soonEmpty")}</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("soonIntro")}</p>
            {bySupplier(soon).map((g) => (
              <div key={g.supplier?.id ?? "none"} className="grid gap-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h3 className="font-semibold break-words">{g.supplier?.name ?? t("noSupplier")}</h3>
                  <span className="num text-sm">{t("paid", { amount: formatBirr(g.value, locale) })}</span>
                </div>
                <ListSheet>
                  {g.batches.map((b) => (
                    <ListRow
                      key={b.id}
                      href={`/stock/${b.itemId}`}
                      prefetch={false}
                      title={itemName(b.names, locale)}
                      sub={
                        <>
                          {b.batchNo ? <span className="num">{t("batch", { no: b.batchNo })}</span> : null}
                          <span className="num">{t("until", { date: formatEthiopianDate(b.expiryDate, locale), days: daysBetween(b.expiryDate, today) })}</span>
                        </>
                      }
                      right={<span className="num font-semibold">{qtyText(b.qty, b.unit)}</span>}
                    />
                  ))}
                </ListSheet>
                {g.supplier ? (
                  <div className="flex flex-wrap items-center gap-x-5">
                    <ShareTextButton
                      lang={locale}
                      label={t("ask")}
                      text={exchangeMessage({
                        lang: locale,
                        pharmacyName: tenant.name,
                        supplierName: g.supplier.name,
                        lines: g.batches.map((b) => ({
                          name: itemName(b.names, locale),
                          qty: b.qty,
                          unit: unitLabel(b.unit),
                          batchNo: b.batchNo,
                          expiry: formatEthiopianDate(b.expiryDate, locale),
                        })),
                      })}
                    />
                    {g.supplier.phone ? (
                      <a href={`tel:${g.supplier.phone}`} className="num inline-flex min-h-12 items-center text-sm underline underline-offset-4">
                        {g.supplier.phone}
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </>
        )}
      </section>

      <section aria-labelledby="expired-removed" className="grid gap-3">
        <h2 id="expired-removed" className="text-lg font-bold print:hidden">{t("removedHeading")}</h2>
        <nav aria-label={t("monthLabel")} className="flex items-center gap-2 md:max-w-md print:hidden">
          {m > -MAX_BACK ? (
            <Link href={`/stock/expired?m=${m - 1}`} scroll={false} className={navLink} aria-label={t("previousMonth")}>
              <ChevronLeft className="size-5" aria-hidden />
            </Link>
          ) : null}
          <span className="num flex-1 text-center font-semibold">{monthName}</span>
          {m < 0 ? (
            <Link href={m === -1 ? "/stock/expired" : `/stock/expired?m=${m + 1}`} scroll={false} className={navLink} aria-label={t("nextMonth")}>
              <ChevronRight className="size-5" aria-hidden />
            </Link>
          ) : null}
        </nav>
        {removed.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("removedEmpty")}</p>
        ) : (
          <>
            <article className="buy-list-sheet buy-list-a4 grid gap-4 rounded-md border bg-card p-4 text-card-foreground">
              <header className="grid gap-0.5 border-b pb-2">
                <p className="font-bold">{tenant.name}</p>
                <h3 className="text-lg font-bold">{t("sheetTitle")}</h3>
                <p className="text-sm">{monthName}</p>
              </header>
              <ol className="divide-y">
                {removed.rows.map((r, i) => (
                  <li key={r.id} className="flex break-inside-avoid items-start gap-3 py-2 text-sm">
                    <span className="num w-5 shrink-0 text-right">{i + 1}</span>
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="font-semibold break-words">{itemName(r.names, locale)}</span>
                      <span className="num">
                        {[r.batchNo ? t("batch", { no: r.batchNo }) : null, r.expiryDate ? t("since", { date: formatEthiopianDate(r.expiryDate, locale) }) : null].filter(Boolean).join(" · ")}
                      </span>
                      <span className="num text-muted-foreground">
                        {t("removedOn", { date: formatEthiopianDate(r.at, locale) })}
                        {r.by ? ` · ${r.by}` : ""}
                      </span>
                    </span>
                    <span className="num grid shrink-0 justify-items-end">
                      <span className="font-semibold">{qtyText(r.qty, r.unit)}</span>
                      <span>{formatBirr(valueOf([r]), locale)}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="num flex items-baseline justify-between gap-3 border-t pt-2 font-bold">
                <span>{t("sheetTotal")}</span>
                <span>{formatBirr(removed.value, locale)}</span>
              </p>
              <dl className="grid gap-5 pt-3 text-sm">
                {(["destroyedOn", "destroyedHow", "responsible", "witness"] as const).map((line) => (
                  <div key={line} className="flex items-end gap-3">
                    <dt className="shrink-0">{t(line)}</dt>
                    <dd aria-hidden className="h-6 flex-1 border-b border-foreground/50" />
                  </div>
                ))}
              </dl>
            </article>
            <div className="print:hidden">
              <BuyListPrintButton label={t("print")} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
