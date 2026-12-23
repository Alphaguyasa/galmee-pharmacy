import "server-only";
import { batchPattern, recallBuyers, type RecallBuyer, type RecallSale } from "@/lib/batch-recall";
import { readByIds } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** Batches shown for one search; more than this means the number typed is too short. */
export const RECALL_BATCHES = 50;

export type RecallBatchDTO = {
  id: string;
  batchNo: string;
  itemId: string;
  names: { en: string; am: string | null; om: string | null };
  unit: string;
  left: number;
  expiryDate: string | null;
  receivedAt: string;
  supplier: { name: string; phone: string | null } | null;
};
export type RecallDTO = { batches: RecallBatchDTO[]; more: boolean; sold: number; withBuyers: number; left: number; buyers: RecallBuyer[] };

/**
 * Every batch whose number holds `q`, and who bought from them. Read with the caller's own rights: row-level security
 * keeps it inside the business. Owner and managers only (it lists customers and patients).
 */
export async function traceBatch(q: string): Promise<RecallDTO | null> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return null;
  const supabase = await createClient();
  const { data: found, error } = await supabase
    .from("stock_batches")
    .select("id, batch_no, item_id, qty, expiry_date, received_at, items(name_en, name_am, name_om, unit)")
    .ilike("batch_no", batchPattern(q))
    .order("received_at", { ascending: false })
    .order("id")
    .limit(RECALL_BATCHES + 1);
  if (error) throw new Error("recall_batches_failed");
  const rows = found.slice(0, RECALL_BATCHES);
  const ids = rows.map((b) => b.id);

  const [moves, deliveries] = await Promise.all([
    readByIds(ids, (some, a, b) =>
      supabase.from("stock_movements").select("id, item_id, ref_id, qty").in("batch_id", some).eq("type", "out").eq("ref_table", "sales").order("id").range(a, b)),
    readByIds(ids, (some, a, b) =>
      supabase.from("ph_purchase_lines").select("id, batch_id, ph_purchase_orders(ph_suppliers(name, phone))").in("batch_id", some).order("id").range(a, b)),
  ]);
  const itemIds = new Set(rows.map((b) => b.item_id));
  const saleIds = [...new Set(moves.flatMap((m) => (m.ref_id ? [m.ref_id] : [])))];
  const sales = await readByIds(saleIds, (some, a, b) =>
    supabase
      .from("sales")
      .select("id, created_at, customers(id, name, phone), ph_sale_receipts(receipt_no), sale_lines(item_id, qty, ph_dose_labels(patient_name), ph_sale_return_lines(qty))")
      .in("id", some)
      .order("id")
      .range(a, b));

  const supplierOf = new Map(deliveries.map((d) => [d.batch_id, d.ph_purchase_orders?.ph_suppliers ?? null]));
  const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
  const traced = recallBuyers(
    moves.flatMap((m) => (m.ref_id && m.item_id ? [{ itemId: m.item_id, saleId: m.ref_id, qty: Number(m.qty) }] : [])),
    sales.map((s): RecallSale => ({
      id: s.id,
      at: s.created_at,
      receiptNo: one(s.ph_sale_receipts)?.receipt_no ?? null,
      customer: s.customers ? { id: s.customers.id, name: s.customers.name, phone: s.customers.phone?.trim() || null } : null,
      lines: s.sale_lines
        .filter((l) => itemIds.has(l.item_id))
        .map((l) => ({ itemId: l.item_id, qty: Number(l.qty), patient: one(l.ph_dose_labels)?.patient_name || null, ph_sale_return_lines: l.ph_sale_return_lines })),
    })),
  );
  return {
    ...traced,
    more: found.length > RECALL_BATCHES,
    left: Math.round(rows.reduce((s, b) => s + Number(b.qty), 0) * 1000) / 1000,
    batches: rows.map((b) => ({
      id: b.id,
      batchNo: b.batch_no ?? "",
      itemId: b.item_id,
      names: { en: b.items?.name_en ?? "", am: b.items?.name_am ?? null, om: b.items?.name_om ?? null },
      unit: b.items?.unit ?? "",
      left: Number(b.qty),
      expiryDate: b.expiry_date,
      receivedAt: b.received_at,
      supplier: supplierOf.get(b.id) ?? null,
    })),
  };
}
