import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, PackageSearch, Phone, Search } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { ExpiryLabel } from "@/components/stock/expiry-label";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/config";
import { readBatchNo } from "@/lib/batch-recall";
import { addisToday, daysBetween, formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatQty, itemName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RECALL_BATCHES, traceBatch } from "@/server/dal/recall";
import { getSession } from "@/server/dal/session";

/** Follow a batch number: what is left, what was sold and who has it (owner and managers). */
export default async function RecallPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const typed = (await searchParams).batch;
  const q = readBatchNo(typed);
  const [found, t, tStock, locale] = await Promise.all([q ? traceBatch(q) : null, getTranslations("recall"), getTranslations("stock"), getLocale() as Promise<Locale>]);
  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);
  const today = addisToday();
  // Boxes of one medicine and tablets of another do not add up.
  const oneUnit = found && new Set(found.batches.map((b) => b.itemId)).size === 1 ? unitLabel(found.batches[0].unit) : null;
  const amount = (n: number) => (oneUnit ? tStock("qty", { qty: formatQty(n), unit: oneUnit }) : formatQty(n));

  return (
    <div className="grid max-w-2xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          {tStock("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>

      <form action="/stock/recall" role="search" className="grid gap-2">
        <label htmlFor="batch" className="font-semibold">{t("label")}</label>
        <div className="flex gap-2">
          <Input id="batch" name="batch" type="search" defaultValue={typeof typed === "string" ? typed.slice(0, 60) : ""} maxLength={60} minLength={2} required autoComplete="off" autoCapitalize="characters" spellCheck={false} className="num" />
          <button type="submit" aria-label={t("find")} className={cn(buttonVariants({ size: "lg" }), "shrink-0")}>
            <Search className="size-5" aria-hidden />
          </button>
        </div>
      </form>

      {!found ? null : found.batches.length === 0 ? (
        <EmptyState icon={PackageSearch} message={t("none", { batch: q ?? "" })} />
      ) : (
        <>
          <section aria-labelledby="recall-batches" className="grid gap-2">
            <h2 id="recall-batches" className="text-lg font-bold">{t("batches")}</h2>
            {found.more ? <p className="num text-sm text-muted-foreground">{t("more", { count: RECALL_BATCHES })}</p> : null}
            <ListSheet>
              {found.batches.map((b) => (
                <ListRow
                  key={b.id}
                  href={`/stock/${b.itemId}`}
                  title={itemName(b.names, locale)}
                  sub={
                    <>
                      <span className="num break-all">{b.batchNo}</span>
                      <span className="num">{t("received", { date: formatEthiopianDate(b.receivedAt, locale) })}</span>
                      {b.supplier ? <span className="num break-words">{[b.supplier.name, b.supplier.phone].filter(Boolean).join(" · ")}</span> : null}
                    </>
                  }
                  right={
                    <>
                      <span className={cn("num font-bold", b.left > 0 && "text-urgent")}>{t("leftHere", { qty: formatQty(b.left) })}</span>
                      {b.expiryDate ? <ExpiryLabel date={b.expiryDate} daysLeft={daysBetween(b.expiryDate, today)} /> : null}
                    </>
                  }
                />
              ))}
            </ListSheet>
            {found.left > 0 ? <p className="rounded-md bg-warn/10 p-3 text-sm font-semibold text-warn">{t("takeOff")}</p> : null}
          </section>

          <dl className="grid grid-cols-3 gap-2">
            {([["left", found.left], ["sold", found.sold], ["withBuyers", found.withBuyers]] as const).map(([key, n]) => (
              <div key={key} className="grid content-start gap-1 rounded-md border bg-card p-3">
                <dt className="text-sm break-words">{t(key)}</dt>
                <dd className="num text-lg font-bold [overflow-wrap:anywhere]">{amount(n)}</dd>
              </div>
            ))}
          </dl>

          <section aria-labelledby="recall-buyers" className="grid gap-2">
            <h2 id="recall-buyers" className="text-lg font-bold">{t("buyers")}</h2>
            {found.buyers.length === 0 ? (
              <p className="text-muted-foreground">{t("nobody")}</p>
            ) : (
              <ul className="divide-y rounded-md border bg-card">
                {found.buyers.map((b) => (
                  <li key={b.key} className="grid gap-2 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 font-semibold break-words">{b.customer?.name ?? b.patient ?? t("noName")}</p>
                      <p className="num shrink-0 font-bold">{amount(b.qty)}</p>
                    </div>
                    {b.customer?.phone ? (
                      <a href={`tel:${b.customer.phone}`} className={cn(buttonVariants({ variant: "outline" }), "num justify-self-start")}>
                        <Phone aria-hidden />
                        {b.customer.phone}
                      </a>
                    ) : null}
                    <ul className="flex flex-wrap gap-x-4">
                      {b.sales.map((s) => (
                        <li key={s.id}>
                          <Link href={`/sales/${s.id}`} prefetch={false} className="num inline-flex min-h-11 items-center text-sm underline underline-offset-4">
                            {[s.receiptNo, s.at ? formatEthiopianDate(s.at, locale) : null].filter(Boolean).join(" · ") || t("sale")}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
