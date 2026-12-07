/**
 * Supplier history: how each supplier delivers. Built from the purchase orders already on the phone's screens,
 * so it is pure and tested without a database.
 *
 * - Late: a fully received order that arrived after its expected date, or an open order whose expected date
 *   has passed (still waiting).
 * - Short: an order where part arrived and the rest is still missing.
 * - Spent this month: the value of orders received in full during the Ethiopian month (unit cost x quantity).
 */
import { addisToday } from "@/lib/ethiopian-date";
import type { OrderStatus, OrderTotals } from "@/lib/purchase-orders";

export type HistoryOrder = {
  id: string;
  supplierId: string;
  status: OrderStatus;
  expectedDate: string | null;
  createdAt: string;
  receivedAt: string | null;
  totals: Pick<OrderTotals, "orderedValue" | "receivedValue" | "outstandingValue">;
};

export type Delivery = "onTime" | "late" | "waiting" | "overdue" | "cancelled";

export function orderDelivery(order: Pick<HistoryOrder, "status" | "expectedDate" | "receivedAt">, today: string): Delivery {
  if (order.status === "cancelled") return "cancelled";
  if (order.status === "received") {
    const arrived = order.receivedAt ? addisToday(new Date(order.receivedAt)) : null;
    return order.expectedDate && arrived && arrived > order.expectedDate ? "late" : "onTime";
  }
  return order.expectedDate && today > order.expectedDate ? "overdue" : "waiting";
}

export function isShort(order: Pick<HistoryOrder, "status">): boolean {
  return order.status === "partial";
}

export type SupplierSummary = {
  orders: number;
  open: number;
  /** Arrived late, or overdue and still waiting. */
  late: number;
  short: number;
  spentThisMonth: number;
  lastOrderAt: string | null;
};

const empty = (): SupplierSummary => ({ orders: 0, open: 0, late: 0, short: 0, spentThisMonth: 0, lastOrderAt: null });

export function summarizeSupplier(orders: HistoryOrder[], today: string, month: { from: string; to: string }): SupplierSummary {
  const s = empty();
  for (const o of orders) {
    if (o.status === "cancelled") continue;
    s.orders += 1;
    if (o.status === "ordered" || o.status === "partial") s.open += 1;
    const d = orderDelivery(o, today);
    if (d === "late" || d === "overdue") s.late += 1;
    if (isShort(o)) s.short += 1;
    if (o.status === "received" && o.receivedAt) {
      const day = addisToday(new Date(o.receivedAt));
      if (day >= month.from && day <= month.to) s.spentThisMonth += o.totals.receivedValue;
    }
    if (!s.lastOrderAt || o.createdAt > s.lastOrderAt) s.lastOrderAt = o.createdAt;
  }
  s.spentThisMonth = Math.round(s.spentThisMonth * 100) / 100;
  return s;
}

/** One summary per supplier id (suppliers without orders get none). */
export function summarizeBySupplier(
  orders: HistoryOrder[],
  today: string,
  month: { from: string; to: string },
): Map<string, SupplierSummary> {
  const groups = new Map<string, HistoryOrder[]>();
  for (const o of orders) groups.set(o.supplierId, [...(groups.get(o.supplierId) ?? []), o]);
  return new Map([...groups].map(([id, list]) => [id, summarizeSupplier(list, today, month)]));
}
