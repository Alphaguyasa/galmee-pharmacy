import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CalendarX, Clock, PackageMinus, Phone, Truck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { StatusBadge } from "@/components/galmee/status-badge";
import { OrderStatusBadge } from "@/components/orders/order-status";
import type { Locale } from "@/i18n/config";
import { addisToday, ethiopianMonthRange, formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import { isShort, orderDelivery, summarizeSupplier } from "@/lib/supplier-history";
import { listAllSuppliers, listHistoryOrders } from "@/server/dal/purchasing";
import { SupplierBook } from "@/components/stock/supplier-book";
import { getSupplierBook } from "@/server/dal/supplier-debts";
import { getSession } from "@/server/dal/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SupplierHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const [suppliers, orders, t, to, locale, book] = await Promise.all([
    listAllSuppliers(),
    listHistoryOrders(id),
    getTranslations("supplierHistory"),
    getTranslations("orders"),
    getLocale() as Promise<Locale>,
    getSupplierBook(id),
  ]);
  const supplier = suppliers.find((s) => s.id === id);
  if (!supplier) notFound();

  const today = addisToday();
  const month = ethiopianMonthRange(today);
  const summary = summarizeSupplier(orders, today, month);

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock/suppliers" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold break-words">{supplier.name}</h1>
        {supplier.phone ? (
          <a href={`tel:${supplier.phone}`} className="inline-flex min-h-11 w-fit items-center gap-2 text-sm text-primary underline underline-offset-4">
            <Phone className="size-4" aria-hidden />
            <span className="num" dir="ltr">
              {supplier.phone}
            </span>
          </a>
        ) : null}
      </div>

      {book ? <SupplierBook book={book} today={today} /> : null}

      <dl className="grid grid-cols-2 gap-3">
        <div className="grid gap-1 rounded-md border bg-card p-3">
          <dt className="text-sm">{t("spentThisMonth")}</dt>
          <dd className="num text-lg font-bold [overflow-wrap:anywhere]">{formatBirr(summary.spentThisMonth, locale)}</dd>
        </div>
        <div className="grid gap-1 rounded-md border bg-card p-3">
          <dt className="text-sm">{t("orders")}</dt>
          <dd className="num text-lg font-bold">{summary.orders}</dd>
          {summary.open > 0 ? <dd className="text-sm text-muted-foreground">{t("open", { count: summary.open })}</dd> : null}
        </div>
        <div className="grid gap-1 rounded-md border bg-card p-3">
          <dt className="text-sm">{t("late")}</dt>
          <dd className={`num text-lg font-bold ${summary.late > 0 ? "text-urgent" : ""}`}>{summary.late}</dd>
        </div>
        <div className="grid gap-1 rounded-md border bg-card p-3">
          <dt className="text-sm">{t("short")}</dt>
          <dd className={`num text-lg font-bold ${summary.short > 0 ? "text-warn" : ""}`}>{summary.short}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">{t("explain")}</p>

      {orders.length === 0 ? (
        <EmptyState icon={Truck} message={t("empty")} />
      ) : (
        <ListSheet>
          {orders.map((order) => {
            const delivery = orderDelivery(order, today);
            return (
              <ListRow
                key={order.id}
                href={`/stock/orders/${order.id}`}
                title={formatEthiopianDate(order.createdAt.slice(0, 10), locale)}
                sub={
                  <span className="flex flex-wrap gap-1.5">
                    {delivery === "late" ? (
                      <StatusBadge tone="urgent" icon={Clock} className="whitespace-normal">
                        {t("arrivedLate")}
                      </StatusBadge>
                    ) : delivery === "overdue" ? (
                      <StatusBadge tone="urgent" icon={CalendarX} className="whitespace-normal">
                        {t("overdue")}
                      </StatusBadge>
                    ) : null}
                    {isShort(order) ? (
                      <StatusBadge tone="warn" icon={PackageMinus} className="whitespace-normal">
                        {t("shortBadge", { value: formatBirr(order.totals.outstandingValue, locale) })}
                      </StatusBadge>
                    ) : null}
                    {order.expectedDate ? (
                      <span className="num text-sm text-muted-foreground">
                        {to("expectedOn", { date: formatEthiopianDate(order.expectedDate, locale) })}
                      </span>
                    ) : null}
                  </span>
                }
                right={
                  <>
                    <span className="num font-semibold">{formatBirr(order.totals.orderedValue, locale)}</span>
                    <OrderStatusBadge status={order.status} />
                  </>
                }
              />
            );
          })}
        </ListSheet>
      )}
    </div>
  );
}
