import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Receipt } from "@/components/galmee/receipt";
import { PrintReceiptButton } from "@/components/galmee/print-receipt-button";
import { buttonVariants } from "@/components/ui/button";
import { TelegramReceipt } from "@/components/receipts/telegram-receipt";
import { cn } from "@/lib/utils";
import { TELEGRAM_SEND_LIMIT } from "@/server/dal/receipts";
import { saleReceiptView } from "@/server/sale-receipt-view";

const RECEIPT_ID = "sale-receipt";

/** The receipt for one sale: shown right after the sale and for any reprint later. */
export default async function SaleReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ w?: string }>;
}) {
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const width = (await searchParams).w === "80" ? 80 : 58;

  const [view, t] = await Promise.all([saleReceiptView(parsed.data), getTranslations("receipt")]);
  if (!view) notFound();
  const { sale, data, role } = view;

  return (
    <div className="grid max-w-md gap-5">
      <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("widthLabel")}>
        <span className="text-sm text-muted-foreground">{t("widthLabel")}</span>
        {([58, 80] as const).map((w) => (
          <Link
            key={w}
            href={w === 80 ? `/sales/${sale.saleId}?w=80` : `/sales/${sale.saleId}`}
            replace
            aria-current={w === width ? "true" : undefined}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm font-semibold",
              w === width ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {t(w === 80 ? "width80" : "width58")}
          </Link>
        ))}
      </div>

      <Receipt data={data} width={width} id={RECEIPT_ID} />
      {sale.receiptNo ? null : <p className="text-sm text-muted-foreground">{t("noNumber")}</p>}

      <div className="grid grid-cols-2 gap-2">
        <PrintReceiptButton targetId={RECEIPT_ID} label={t("print")} />
        <Link href="/sell" className={cn(buttonVariants())}>
          {t("newSale")}
        </Link>
      </div>

      {sale.receiptNo && sale.customerId && sale.customerName ? (
        <TelegramReceipt
          saleId={sale.saleId}
          customerName={sale.customerName}
          onTelegram={sale.customerOnTelegram}
          sends={sale.telegramSends}
          limit={TELEGRAM_SEND_LIMIT}
          canInvite={role === "owner" || role === "manager"}
        />
      ) : null}
    </div>
  );
}
