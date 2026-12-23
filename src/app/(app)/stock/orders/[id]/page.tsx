import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { CancelOrderButton } from "@/components/orders/cancel-order-button";
import { OrderStatusBadge } from "@/components/orders/order-status";
import { OrderMessage } from "@/components/orders/order-message";
import { buttonVariants } from "@/components/ui/button";
import { PriceAlerts } from "@/components/stock/price-alerts";
import { pricesAfterDelivery } from "@/lib/price-check";
import { ReceiveOrderForm } from "@/components/orders/receive-order-form";
import { remainingQty } from "@/lib/purchase-orders";
import type { MessageLang } from "@/lib/supplier-order-message";
import type { Locale } from "@/i18n/config";
import { daysBetween, formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr, formatQty, itemName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getPurchaseOrder } from "@/server/dal/purchasing";
import { getPriceCheck } from "@/server/dal/shelf";
import { hasSupplierBook } from "@/server/dal/supplier-debts";
import { getSession } from "@/server/dal/session";

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ arrived?: string }> }) {
  const { profile, tenant } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();

  const [order, t, tStock, locale, stockAm, stockOm, stockEn, supplierBook, tDebts, { arrived: cost }] = await Promise.all([
    getPurchaseOrder(parsed.data),
    getTranslations("orders"),
    getTranslations("stock"),
    getLocale() as Promise<Locale>,
    getTranslations({ locale: "am", namespace: "stock" }),
    getTranslations({ locale: "om", namespace: "stock" }),
    getTranslations({ locale: "en", namespace: "stock" }),
    hasSupplierBook(),
    getTranslations("supplierDebts"),
    searchParams,
  ]);
  if (!order) notFound();
  // The order text in each language, built here so the supplier's language can be picked on the phone.
  // A part-delivered order lists only what is still to come.
  const stillToCome = order.status === "partial" ? order.lines.filter((l) => remainingQty(l) > 0) : order.lines;
  const unitIn = { am: stockAm, om: stockOm, en: stockEn };
  const perLang = Object.fromEntries(
    (["am", "om", "en"] as const).map((l) => [
      l,
      {
        date: formatEthiopianDate(order.createdAt.slice(0, 10), l),
        expected: order.expectedDate ? formatEthiopianDate(order.expectedDate, l) : null,
        lines: stillToCome.map((line) => ({
          name: itemName(line.names, l),
          qty: order.status === "partial" ? remainingQty(line) : line.qty,
          unit: unitIn[l].has(`units.${line.unit}`) ? unitIn[l](`units.${line.unit}`) : line.unit,
        })),
      },
    ]),
  ) as Record<MessageLang, { date: string; expected: string | null; lines: { name: string; qty: number; unit: string }[] }>;
  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);
  // For two weeks after the goods came in; later the price has had its own history.
  const fresh = !order.receivedAt || daysBetween(new Date(), order.receivedAt) <= 14;
  const arrived = fresh
    ? order.lines.filter((l) => l.receivedQty > 0).map((l) => ({ id: l.itemId, names: l.names, price: l.price, cost: l.unitCost }))
    : [];
  // The usual markup needs every price in the pharmacy, so it is only read when there is something to suggest.
  const priceAlerts =
    pricesAfterDelivery(arrived, null).length > 0 ? pricesAfterDelivery(arrived, (await getPriceCheck()).markup) : [];
  const canReceive = order.status === "ordered" || order.status === "partial";

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock/orders" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("backToOrders")}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="min-w-0 text-[1.5625rem] leading-tight font-bold break-words">{order.supplierName}</h1>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="num text-sm text-muted-foreground">
          {t("orderedOn", {
            date: formatEthiopianDate(order.createdAt.slice(0, 10), locale),
          })}
          {order.expectedDate ? ` · ${t("expectedOn", { date: formatEthiopianDate(order.expectedDate, locale) })}` : ""}
          {order.receivedAt
            ? ` · ${t("receivedOn", { date: formatEthiopianDate(order.receivedAt.slice(0, 10), locale) })}`
            : ""}
        </p>
        {order.notes ? <p className="text-sm break-words">{order.notes}</p> : null}
      </div>

      <dl className="grid grid-cols-2 gap-3 rounded-md border bg-card p-3">
        <div className="grid gap-0.5">
          <dt className="text-sm text-muted-foreground">{t("orderedValue")}</dt>
          <dd className="num font-semibold">{formatBirr(order.totals.orderedValue, locale)}</dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-sm text-muted-foreground">{t("outstandingValue")}</dt>
          <dd className="num font-semibold">{formatBirr(order.totals.outstandingValue, locale)}</dd>
        </div>
      </dl>

      <section className="grid gap-2" aria-labelledby="lines-heading">
        <h2 id="lines-heading" className="font-semibold">
          {t("linesHeading")}
        </h2>
        <ListSheet>
          {order.lines.map((line) => (
            <ListRow
              key={line.id}
              title={itemName(line.names, locale)}
              sub={
                <>
                  <span className="num">
                    {t("lineOrdered", {
                      qty: formatQty(line.qty),
                      unit: unitLabel(line.unit),
                      cost: formatBirr(line.unitCost, locale),
                    })}
                  </span>
                  {line.receivedQty > 0 ? (
                    <span className="num">
                      {t("lineReceived", {
                        qty: formatQty(line.receivedQty),
                        unit: unitLabel(line.unit),
                      })}
                      {line.expiryDate ? ` · ${formatEthiopianDate(line.expiryDate, locale)}` : ""}
                    </span>
                  ) : null}
                </>
              }
              right={<span className="num font-semibold">{formatBirr(line.qty * line.unitCost, locale)}</span>}
            />
          ))}
        </ListSheet>
      </section>

      {supplierBook && cost && /^\d{1,9}\.\d{2}$/.test(cost) ? (
        <Link href={`/stock/suppliers/${order.supplierId}/entry?kind=bill&amount=${cost}`} className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-auto min-h-12 whitespace-normal")}>
          {tDebts("onCredit")}
        </Link>
      ) : null}

      <PriceAlerts rows={priceAlerts} />

      {canReceive && stillToCome.length > 0 ? (
        <OrderMessage
          defaultLang={locale}
          pharmacyName={tenant.name}
          supplierName={order.supplierName}
          supplierPhone={order.supplierPhone}
          perLang={perLang}
          notes={order.notes}
        />
      ) : null}

      {canReceive ? (
        <ReceiveOrderForm
          key={order.lines.map((l) => l.receivedQty).join("|")}
          orderId={order.id}
          lines={order.lines}
        />
      ) : null}

      {order.status === "ordered" ? <CancelOrderButton orderId={order.id} /> : null}
    </div>
  );
}
