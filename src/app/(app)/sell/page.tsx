import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ReceiptText } from "lucide-react";
import { SellForm } from "@/components/sell/sell-form";
import { listCustomers } from "@/server/dal/customers";
import { partPaymentOn } from "@/server/dal/sales";
import { getSession } from "@/server/dal/session";
import { voiceCounterAvailable } from "@/server/dal/voice";

export default async function SellPage() {
  const [session, customers, partPayment, t, tFind] = await Promise.all([getSession(), listCustomers({ owing: false }), partPaymentOn(), getTranslations("sell"), getTranslations("findSale")]);
  // Only shows or hides the reason field; the database refuses an override from anyone else.
  const canOverride = session.profile.role === "owner" || session.profile.role === "manager";

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <Link href="/sales" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ReceiptText className="size-4 shrink-0" aria-hidden />
          {tFind("title")}
        </Link>
      </div>
      <SellForm userId={session.userId} customers={customers.map((c) => ({ id: c.id, name: c.name }))} canOverride={canOverride} partPayment={partPayment} voice={voiceCounterAvailable()} />
    </div>
  );
}
