import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { CancelOrderButton } from "@/components/orders/cancel-order-button";
import { OrderStatusBadge } from "@/components/orders/order-status";
import { ReceiveOrderForm } from "@/components/orders/receive-order-form";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr, formatQty, itemName } from "@/lib/format";
import { getPurchaseOrder } from "@/server/dal/purchasing";
import { getSession } from "@/server/dal/session";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();

  const [order, t, tStock, locale] = await Promise.all([
    getPurchaseOrder(parsed.data),
    getTranslations("orders"),
    getTranslations("stock"),
    getLocale() as Promise<Locale>,
  ]);
  if (!order) notFound();
  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);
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
