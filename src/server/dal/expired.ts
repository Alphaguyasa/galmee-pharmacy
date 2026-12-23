import "server-only";
import { EXCHANGE_DAYS, splitByDate, valueOf, type DatedBatch } from "@/lib/expired-stock";
import { addisToday, shiftIsoDay } from "@/lib/ethiopian-date";
import { dayStartUtc } from "@/lib/galmee/eth-calendar";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { memberNames } from "./medicine";
import { getSession } from "./session";

const ROW_CAP = 10_000;

type Named = { itemId: string; names: { en: string; am: string | null; om: string | null }; unit: string; batchNo: string | null };
export type ExpiredBatchDTO = DatedBatch & Named;
export type RemovedDTO = Named & { id: string; at: string; qty: number; cost: number; expiryDate: string | null; by: string | null };

/** Batches past their date and those a supplier may still take back. Owner and managers only: it shows costs. */
export async function getDatedStock(): Promise<{ expired: ExpiredBatchDTO[]; soon: ExpiredBatchDTO[] }> {
  await getSession();
  const today = addisToday();
  const until = shiftIsoDay(today, EXCHANGE_DAYS);
  const supabase = await createClient();
  const { rows } = await readPages(
    (a, b) =>
      supabase
        .from("stock_batches")
        .select("id, item_id, batch_no, expiry_date, qty, cost, items(name_en, name_am, name_om, unit)")
        .gt("qty", 0)
        .lte("expiry_date", until)
        .order("id")
        .range(a, b),
    ROW_CAP,
  );
  const deliveries = await readByIds(rows.map((r) => r.id), (some, a, b) =>
    supabase.from("ph_purchase_lines").select("id, batch_id, ph_purchase_orders(ph_suppliers(id, name, phone))").in("batch_id", some).order("id").range(a, b));
  const supplierOf = new Map(deliveries.map((d) => [d.batch_id, d.ph_purchase_orders?.ph_suppliers ?? null]));
  return splitByDate(
    rows.flatMap((r) =>
      r.expiry_date
        ? [{
            id: r.id,
            itemId: r.item_id,
            names: { en: r.items?.name_en ?? "", am: r.items?.name_am ?? null, om: r.items?.name_om ?? null },
            unit: r.items?.unit ?? "",
            batchNo: r.batch_no?.trim() || null,
            expiryDate: r.expiry_date,
            qty: Number(r.qty),
            cost: Number(r.cost ?? 0),
            supplier: supplierOf.get(r.id) ?? null,
          }]
        : [],
    ),
    today,
    until,
  );
}

/** What was taken off the shelf as expired between two days, oldest first, with who did it. */
export async function getRemovedExpired(from: string, to: string): Promise<{ rows: RemovedDTO[]; value: number }> {
  await getSession();
  const supabase = await createClient();
  const [{ rows }, people] = await Promise.all([
    readPages(
      (a, b) =>
        supabase
          .from("stock_movements")
          .select("id, item_id, qty, created_at, user_id, items(name_en, name_am, name_om, unit), stock_batches(batch_no, expiry_date, cost)")
          .eq("type", "adjust")
          .eq("reason", "expired")
          .lt("qty", 0)
          .gte("created_at", dayStartUtc(from))
          .lt("created_at", dayStartUtc(shiftIsoDay(to, 1)))
          .order("created_at")
          .order("id")
          .range(a, b),
      ROW_CAP,
    ),
    memberNames(),
  ]);
  const removed = rows.map((r) => ({
    id: r.id,
    at: r.created_at ?? "",
    itemId: r.item_id,
    names: { en: r.items?.name_en ?? "", am: r.items?.name_am ?? null, om: r.items?.name_om ?? null },
    unit: r.items?.unit ?? "",
    batchNo: r.stock_batches?.batch_no?.trim() || null,
    expiryDate: r.stock_batches?.expiry_date ?? null,
    qty: -Number(r.qty),
    cost: Number(r.stock_batches?.cost ?? 0),
    by: (r.user_id && people.get(r.user_id)) || null,
  }));
  return { rows: removed, value: valueOf(removed) };
}
