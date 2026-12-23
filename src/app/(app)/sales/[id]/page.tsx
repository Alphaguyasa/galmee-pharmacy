import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { DoseLabel } from "@/components/galmee/dose-label";
import { Receipt } from "@/components/galmee/receipt";
import { PrintReceiptButton } from "@/components/galmee/print-receipt-button";
import { SendText } from "@/components/galmee/send-text";
import { buttonVariants } from "@/components/ui/button";
import { SaleReturns } from "@/components/sales/sale-returns";
import { TelegramReceipt } from "@/components/receipts/telegram-receipt";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatQty, itemName } from "@/lib/format";
import { doseSentence } from "@/lib/galmee/dose-label";
import { cn } from "@/lib/utils";
import { saleText } from "@/lib/customer-messages";
import { getCustomer } from "@/server/dal/customers";
import { listSaleDoseLabels } from "@/server/dal/dose-labels";
import { TELEGRAM_SEND_LIMIT } from "@/server/dal/receipts";
import { getSaleReturns } from "@/server/dal/returns";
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

  const [view, back, labels, t, tLabel, locale] = await Promise.all([
    saleReceiptView(parsed.data),
    getSaleReturns(parsed.data),
    listSaleDoseLabels(parsed.data),
    getTranslations("receipt"),
    getTranslations("doseLabel"),
    getLocale() as Promise<Locale>,
  ]);
  if (!view) notFound();
  const { sale, data, role } = view;
  // A receipt must open even when the credit book cannot be read; then only the number and the balance are missing.
  const customer = sale.customerId ? await getCustomer(sale.customerId).catch(() => null) : null;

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

      <SendText
        lang={locale}
        phone={customer?.phone ?? null}
        text={saleText(locale, { shop: data.tenant.name, receiptNo: sale.receiptNo, at: sale.createdAt, total: sale.total, paid: sale.paid, balance: customer?.balance ?? null })}
      />

      <section aria-labelledby="dose-labels" className="grid gap-3">
        <h2 id="dose-labels" className="text-lg font-bold">
          {tLabel("sectionTitle")}
        </h2>
        <ul className="grid gap-4">
          {sale.lines.map((line) => {
            const saved = labels.get(line.lineId);
            const name = itemName(line.names, locale);
            const labelId = `dose-${line.lineId}`;
            return (
              <li key={line.lineId} className="grid gap-2 border-b pb-4 last:border-b-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold break-words">{name}</span>
                  <span className="num shrink-0 text-sm text-muted-foreground">× {formatQty(line.qty)}</span>
                </div>
                {saved ? (
                  <>
                    <p className="text-sm" lang={saved.lang}>
                      {doseSentence(saved, saved.lang)}
                    </p>
                    <DoseLabel
                      id={labelId}
                      className="sr-only print:not-sr-only"
                      data={{
                        ...saved,
                        tenantName: data.tenant.name,
                        drug: itemName(line.names, saved.lang),
                        ethDate: formatEthiopianDate(sale.createdAt, saved.lang),
                      }}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <PrintReceiptButton targetId={labelId} label={tLabel("print")} />
                      <Link href={`/sales/${sale.saleId}/label/${line.lineId}`} className={cn(buttonVariants({ variant: "ghost" }))}>
                        {tLabel("edit")}
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-muted-foreground">{tLabel("none")}</span>
                    <Link href={`/sales/${sale.saleId}/label/${line.lineId}`} className={cn(buttonVariants({ variant: "outline" }))}>
                      {tLabel("add")}
                    </Link>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {back ? <SaleReturns sale={sale} back={back} canReturn={role === "owner" || role === "manager"} /> : null}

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
