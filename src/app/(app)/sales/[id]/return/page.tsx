import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { ReturnForm } from "@/components/sales/return-form";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr, itemName } from "@/lib/format";
import { getCustomer } from "@/server/dal/customers";
import { getSaleReceipt } from "@/server/dal/receipts";
import { getSaleReturns } from "@/server/dal/returns";
import { getSession } from "@/server/dal/session";

/** Take a sale back, all of it or some of it (owner and managers): stock, debt and money are put right together. */
export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const saleId = parsed.data;
  const [{ profile }, sale, back, t, locale] = await Promise.all([
    getSession(), getSaleReceipt(saleId), getSaleReturns(saleId), getTranslations("saleReturn"), getLocale() as Promise<Locale>,
  ]);
  if (!sale || !back) notFound();
  if (profile.role !== "owner" && profile.role !== "manager") redirect(`/sales/${saleId}`);
  const customer = sale.customerId && sale.paid < sale.total ? await getCustomer(sale.customerId) : null;

  return (
    <div className="grid max-w-md gap-5">
      <div className="grid gap-1">
        <Link href={`/sales/${saleId}`} className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("backToSale")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="num text-muted-foreground">
          {[sale.receiptNo, formatEthiopianDate(sale.createdAt, locale), formatBirr(sale.total, locale), sale.customerName].filter(Boolean).join(" · ")}
        </p>
      </div>
      <ReturnForm
        saleId={saleId}
        lines={sale.lines.map((l) => ({ lineId: l.lineId, name: itemName(l.names, locale), unit: l.unit, qty: l.qty, price: l.price, returned: back.returnedByLine.get(l.lineId) ?? 0 }))}
        credit={customer ? { name: customer.name, onCredit: sale.total - sale.paid, alreadyOffDebt: back.offDebt, balance: customer.balance } : null}
        paidWith={sale.method}
      />
    </div>
  );
}
