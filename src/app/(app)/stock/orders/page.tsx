import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus, Truck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { OrderStatusBadge } from "@/components/orders/order-status";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listPurchaseOrders } from "@/server/dal/purchasing";
import { getSession } from "@/server/dal/session";

export default async function OrdersPage() {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");

  const [orders, t, locale] = await Promise.all([
    listPurchaseOrders(),
    getTranslations("orders"),
    getLocale() as Promise<Locale>,
  ]);
  const waiting = orders.filter((o) => o.status === "ordered" || o.status === "partial");
  const outstanding = waiting.reduce((sum, o) => sum + o.totals.outstandingValue, 0);

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-1">
        <Link href="/stock" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        {waiting.length > 0 ? (
          <p className="num text-sm text-muted-foreground">
            {t("waitingSummary", {
              count: waiting.length,
              value: formatBirr(outstanding, locale),
            })}
          </p>
        ) : null}
      </div>

      <Link href="/stock/orders/new" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-fit")}>
        <Plus className="size-5" aria-hidden />
        {t("new")}
      </Link>

      {orders.length === 0 ? (
        <EmptyState icon={Truck} message={t("empty")} />
      ) : (
        <ListSheet>
          {orders.map((order) => (
            <ListRow
              key={order.id}
              href={`/stock/orders/${order.id}`}
              title={order.supplierName}
              sub={
                <>
                  <span className="num">
                    {t("orderedOn", {
                      date: formatEthiopianDate(order.createdAt.slice(0, 10), locale),
                    })}
                    {order.expectedDate
                      ? ` · ${t("expectedOn", { date: formatEthiopianDate(order.expectedDate, locale) })}`
                      : ""}
                  </span>
                  <span className="num">
                    {t("lineCount", { count: order.totals.lineCount })}
                    {order.totals.openLines > 0 && order.status !== "cancelled"
                      ? ` · ${t("openLines", { count: order.totals.openLines })}`
                      : ""}
                  </span>
                </>
              }
              right={
                <>
                  <span className="num font-semibold">{formatBirr(order.totals.orderedValue, locale)}</span>
                  <OrderStatusBadge status={order.status} />
                </>
              }
            />
          ))}
        </ListSheet>
      )}
    </div>
  );
}
