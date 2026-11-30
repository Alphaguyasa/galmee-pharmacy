import { CircleCheck, CircleDashed, CircleSlash, Truck } from "lucide-react";
import { useTranslations } from "next-intl";
import { StatusBadge } from "@/components/galmee/status-badge";
import type { OrderStatus } from "@/lib/purchase-orders";

const LOOK = {
  ordered: { tone: "sync", icon: Truck },
  partial: { tone: "warn", icon: CircleDashed },
  received: { tone: "ok", icon: CircleCheck },
  cancelled: { tone: "neutral", icon: CircleSlash },
} as const;

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const t = useTranslations("orders.status");
  const look = LOOK[status];
  return (
    <StatusBadge tone={look.tone} icon={look.icon}>
      {t(status)}
    </StatusBadge>
  );
}
