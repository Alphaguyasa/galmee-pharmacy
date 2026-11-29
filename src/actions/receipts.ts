"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { renderTelegramText } from "@/lib/galmee/receipt";
import { customerTelegramLink, queueSaleReceiptTelegram, type TelegramSendResult } from "@/server/dal/receipts";
import { saleReceiptView } from "@/server/sale-receipt-view";

const saleIdSchema = z.uuid();

/** "Send to Telegram" on a sale receipt: the text is rendered here from the stored sale, then queued. */
export async function sendReceiptToTelegram(saleId: unknown): Promise<TelegramSendResult> {
  const parsed = saleIdSchema.safeParse(saleId);
  if (!parsed.success) return { ok: false, code: "not_found" };
  const view = await saleReceiptView(parsed.data);
  if (!view) return { ok: false, code: "not_found" };
  if (!view.sale.receiptNo) return { ok: false, code: "no_number" };
  if (!view.sale.customerOnTelegram) return { ok: false, code: "not_bound" };
  const result = await queueSaleReceiptTelegram(parsed.data, renderTelegramText(view.data));
  if (result.ok) revalidatePath(`/sales/${parsed.data}`);
  return result;
}

/** A one-time link the customer opens in Telegram to get receipts there (owner or manager). */
export async function inviteCustomerToTelegram(saleId: unknown): Promise<{ ok: true; url: string } | { ok: false }> {
  const parsed = saleIdSchema.safeParse(saleId);
  if (!parsed.success) return { ok: false };
  const view = await saleReceiptView(parsed.data);
  // The customer comes from the stored sale, never from the browser.
  if (!view?.sale.customerId || view.sale.customerOnTelegram) return { ok: false };
  if (view.role !== "owner" && view.role !== "manager") return { ok: false };
  const url = await customerTelegramLink(view.sale.customerId);
  return url ? { ok: true, url } : { ok: false };
}
