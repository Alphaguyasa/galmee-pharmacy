import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

export type SaleReceiptDTO = {
  saleId: string;
  /** Issued by the database with the sale; null for sales recorded before numbering started. */
  receiptNo: string | null;
  createdAt: string;
  total: number;
  paid: number;
  /** Payment method code; "credit" when nothing was paid at the till. */
  method: string;
  customerName: string | null;
  /** The sale's customer, for the Telegram invite (never the chat id itself). */
  customerId: string | null;
  /** The customer has bound Telegram, so the receipt can be sent there. */
  customerOnTelegram: boolean;
  /** How many times this receipt was already sent to Telegram (the database allows 3). */
  telegramSends: number;
  lines: { lineId: string; itemId: string; names: { en: string; am: string | null; om: string | null }; unit: string; qty: number; price: number }[];
};

/**
 * One sale as it was recorded: stored line prices, never today's prices, so a reprint
 * always matches the first print. Row-level security keeps it inside the caller's business.
 */
export async function getSaleReceipt(saleId: string): Promise<SaleReceiptDTO | null> {
  await getSession();
  const supabase = await createClient();
  const [sale, receipt, sends] = await Promise.all([
    supabase
      .from("sales")
      .select(
        "id, total, paid, method, created_at, customers(id, name, telegram_chat_id), sale_lines(id, item_id, qty, price, items(name_en, name_am, name_om, unit))",
      )
      .eq("id", saleId)
      .maybeSingle(),
    supabase.from("ph_sale_receipts").select("receipt_no").eq("sale_id", saleId).maybeSingle(),
    supabase.from("ph_receipt_sends").select("id", { count: "exact", head: true }).eq("sale_id", saleId),
  ]);
  if (sale.error) throw new Error("sale_receipt_failed");
  if (!sale.data) return null;
  const s = sale.data;
  const total = Number(s.total);
  const paid = Number(s.paid);
  return {
    saleId: s.id,
    // A missing number (older sale, or numbering not switched on yet) prints without one.
    receiptNo: receipt.error ? null : (receipt.data?.receipt_no ?? null),
    createdAt: s.created_at,
    total,
    paid,
    method: paid < total && s.customers ? "credit" : String(s.method),
    customerName: s.customers?.name ?? null,
    customerId: s.customers?.id ?? null,
    customerOnTelegram: Boolean(s.customers?.telegram_chat_id?.trim()),
    // The send log is read-only for the app; if it cannot be read, the database limit still applies.
    telegramSends: sends.error ? 0 : (sends.count ?? 0),
    lines: s.sale_lines.map((l) => ({
      lineId: l.id,
      itemId: l.item_id,
      names: { en: l.items?.name_en ?? "", am: l.items?.name_am ?? null, om: l.items?.name_om ?? null },
      unit: l.items?.unit ?? "",
      qty: Number(l.qty),
      price: Number(l.price),
    })),
  };
}

export const TELEGRAM_SEND_LIMIT = 3;

export type TelegramSendResult =
  | { ok: true }
  | { ok: false; code: "not_bound" | "no_number" | "limit" | "not_found" | "generic" };

/**
 * Queues the receipt text for the customer's Telegram. The database checks the sale is in this business,
 * that the customer bound Telegram, that the text names this receipt number, and the 3-send limit.
 */
export async function queueSaleReceiptTelegram(saleId: string, body: string): Promise<TelegramSendResult> {
  await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_queue_sale_receipt", { p_sale: saleId, p_body: body });
  if (!error) return { ok: true };
  const m = error.message;
  if (m.includes("customer_not_bound")) return { ok: false, code: "not_bound" };
  if (m.includes("no_receipt_no")) return { ok: false, code: "no_number" };
  if (m.includes("send_limit")) return { ok: false, code: "limit" };
  if (m.includes("sale_not_found")) return { ok: false, code: "not_found" };
  return { ok: false, code: "generic" };
}

/** A one-time Telegram link (15 minutes) that binds this customer to receipts. Owner or manager only. */
export async function customerTelegramLink(customerId: string): Promise<string | null> {
  const session = await getSession();
  if (session.profile.role !== "owner" && session.profile.role !== "manager") return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bot_create_link_code", { p_kind: "customer", p_customer: customerId });
  if (error || typeof data !== "string" || !data.startsWith("https://t.me/")) return null;
  return data;
}
