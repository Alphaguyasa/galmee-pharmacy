import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, EyeOff, PackagePlus, Pencil } from "lucide-react";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { StatusBadge } from "@/components/galmee/status-badge";
import { CorrectCount } from "@/components/stock/correct-count";
import { ExpiryLabel } from "@/components/stock/expiry-label";
import { HideMedicine } from "@/components/stock/hide-medicine";
import { MarginLine } from "@/components/stock/item-form";
import { WriteOffButton } from "@/components/stock/write-off-button";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatAddisTime, formatBirr, formatQty, itemName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getMedicine, listMovements, listPriceChanges, MOVEMENT_LIMIT } from "@/server/dal/medicine";
import { getSession } from "@/server/dal/session";
import { itemIdSchema } from "@/server/validation";

export default async function MedicinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!itemIdSchema.safeParse(id).success) notFound();
  const [{ profile }, medicine, movements, prices, t, tStock, locale] = await Promise.all([
    getSession(),
    getMedicine(id),
    listMovements(id),
    listPriceChanges(id),
    getTranslations("medicine"),
    getTranslations("stock"),
    getLocale() as Promise<Locale>,
  ]);
  if (!medicine) notFound();

  const canManage = profile.role === "owner" || profile.role === "manager";
  const unit = tStock.has(`units.${medicine.unit}`) ? tStock(`units.${medicine.unit}`) : medicine.unit;
  const name = itemName(medicine.names, locale);
  const when = (iso: string) => `${formatEthiopianDate(iso, locale)} · ${formatAddisTime(iso, locale)}`;
  const hasExpired = medicine.batches.some((b) => b.daysLeft !== null && b.daysLeft < 0);
  const low = medicine.onHand < medicine.reorderLevel;

  return (
    <div className="grid max-w-2xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold break-words">{name}</h1>
        {name !== medicine.names.en ? (
          <p lang="en" className="text-muted-foreground">
            {medicine.names.en}
          </p>
        ) : null}
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground empty:hidden">
          {medicine.sku ? <span className="num break-all">{t("code", { code: medicine.sku })}</span> : null}
          {medicine.active ? null : (
            <StatusBadge tone="neutral" icon={EyeOff}>
              {t("hiddenBadge")}
            </StatusBadge>
          )}
        </p>
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            {medicine.active ? (
              <Link href={`/stock/receive?item=${medicine.id}`} className={cn(buttonVariants({ size: "lg" }))}>
                <PackagePlus className="size-5" aria-hidden />
                {t("receive")}
              </Link>
            ) : null}
            <Link href={`/stock/${medicine.id}/edit`} className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
              <Pencil className="size-5" aria-hidden />
              {t("edit")}
            </Link>
          </div>
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-3">
        <div className="grid content-start gap-1 rounded-md border bg-card p-3">
          <dt className="text-sm">{t("onHand")}</dt>
          <dd className={cn("num text-lg font-bold [overflow-wrap:anywhere]", low && "text-warn")}>
            {tStock("qty", { qty: formatQty(medicine.onHand), unit })}
          </dd>
          <dd className="num text-sm text-muted-foreground">{t("reorderAt", { level: formatQty(medicine.reorderLevel) })}</dd>
        </div>
        <div className="grid content-start gap-1 rounded-md border bg-card p-3">
          <dt className="text-sm">{t("price")}</dt>
          <dd className="num text-lg font-bold [overflow-wrap:anywhere]">{formatBirr(medicine.price, locale)}</dd>
          {canManage ? (
            <dd className="grid gap-0.5 text-sm text-muted-foreground">
              <span className="num">
                {t("latestCost")}: {formatBirr(medicine.latestCost, locale)}
              </span>
              <MarginLine price={medicine.price} cost={medicine.latestCost} />
            </dd>
          ) : null}
        </div>
      </dl>

      <section className="grid gap-2" aria-labelledby="batches">
        <h2 id="batches" className="text-lg font-bold">
          {t("batches")}
        </h2>
        {medicine.batches.length === 0 ? (
          <p className="text-muted-foreground">{t("noBatches")}</p>
        ) : (
          <>
            {medicine.batches.length > 1 ? <p className="text-sm text-muted-foreground">{t("batchesHint")}</p> : null}
            <ul className="divide-y rounded-md border bg-card">
              {medicine.batches.map((b) => {
                const label = b.batchNo ? t("batchNo", { no: b.batchNo }) : t("noBatchNo");
                return (
                  <li key={b.id} className="grid gap-2 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="grid min-w-0 gap-0.5">
                        <p className="num font-semibold">{tStock("qty", { qty: formatQty(b.qty), unit })}</p>
                        {canManage && b.batchNo && b.batchNo.trim().length >= 2 ? (
                          <Link href={`/stock/recall?batch=${encodeURIComponent(b.batchNo.trim())}`} prefetch={false} className="num -my-2 w-fit py-2 text-sm break-all underline underline-offset-4">
                            {label}
                          </Link>
                        ) : (
                          <p className="num text-sm break-all text-muted-foreground">{label}</p>
                        )}
                        <p className="num text-sm text-muted-foreground">
                          {t("receivedOn", { date: formatEthiopianDate(b.receivedAt, locale) })}
                        </p>
                        {canManage ? (
                          <p className="num text-sm text-muted-foreground">{t("batchCost", { cost: formatBirr(b.cost, locale) })}</p>
                        ) : null}
                      </div>
                      <ExpiryLabel date={b.expiryDate} daysLeft={b.daysLeft} />
                    </div>
                    {canManage ? (
                      <CorrectCount itemId={medicine.id} batchId={b.id} qty={b.qty} unit={unit} label={label} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {canManage && hasExpired ? <WriteOffButton itemId={medicine.id} name={name} /> : null}
          </>
        )}
      </section>

      <section className="grid gap-2" aria-labelledby="history">
        <h2 id="history" className="text-lg font-bold">
          {t("history")}
        </h2>
        {movements.length === 0 ? (
          <p className="text-muted-foreground">{t("noHistory")}</p>
        ) : (
          <>
            {movements.length === MOVEMENT_LIMIT ? (
              <p className="num text-sm text-muted-foreground">{t("historyHint", { count: MOVEMENT_LIMIT })}</p>
            ) : null}
            <ListSheet>
              {movements.map((m) => (
                <ListRow
                  key={m.id}
                  href={m.saleId ? `/sales/${m.saleId}` : undefined}
                  prefetch={false}
                  title={t(`kinds.${m.kind}`)}
                  sub={
                    <>
                      <span className="num">{when(m.at)}</span>
                      {m.by ? <span>{m.by}</span> : null}
                    </>
                  }
                  right={
                    <span className="num font-semibold">
                      {m.change > 0 ? "+" : "−"}
                      {formatQty(Math.abs(m.change))}
                    </span>
                  }
                />
              ))}
            </ListSheet>
          </>
        )}
      </section>

      {prices.length > 0 ? (
        <section className="grid gap-2" aria-labelledby="price-history">
          <h2 id="price-history" className="text-lg font-bold">
            {t("priceHistory")}
          </h2>
          <ListSheet>
            {prices.map((p) => (
              <ListRow
                key={p.at}
                title={
                  <span className="num">
                    {t("priceFromTo", { from: formatBirr(p.from, locale), to: formatBirr(p.to, locale) })}
                  </span>
                }
                sub={
                  <>
                    <span className="num">{when(p.at)}</span>
                    {p.by ? <span>{p.by}</span> : null}
                  </>
                }
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      {canManage ? <HideMedicine itemId={medicine.id} active={medicine.active} hasStock={medicine.onHand > 0} /> : null}
    </div>
  );
}
