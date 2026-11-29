import "server-only";
import { getLocale } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import type { ReceiptData } from "@/lib/galmee/receipt";
import { saleReceiptData } from "@/lib/sale-receipt";
import { getSaleReceipt, type SaleReceiptDTO } from "@/server/dal/receipts";
import { getSession } from "@/server/dal/session";
import { signedReceiptQr } from "@/server/signed-receipt-qr";

/**
 * One sale's receipt as the paper and the Telegram message both show it, built on the server from the stored
 * sale. The Telegram text is always rendered from this, never taken from the browser.
 */
export async function saleReceiptView(
  saleId: string,
): Promise<{ sale: SaleReceiptDTO; data: ReceiptData; role: string } | null> {
  const [session, sale, locale] = await Promise.all([
    getSession(),
    getSaleReceipt(saleId),
    getLocale() as Promise<Locale>,
  ]);
  if (!sale) return null;
  // The signed code needs the server-issued number; signing the same sale again gives the same code on a reprint.
  const qr = sale.receiptNo ? await signedReceiptQr("sale", sale.saleId) : null;
  const data: ReceiptData = {
    ...saleReceiptData(sale, { name: session.tenant.name }, locale),
    ...(qr ? { qr, qrPurpose: "verify" as const } : {}),
  };
  return { sale, data, role: session.profile.role };
}
