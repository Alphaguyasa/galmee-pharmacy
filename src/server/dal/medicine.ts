import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addisToday, daysBetween } from "@/lib/ethiopian-date";
import { describeMovement, priceChanges, type AdjustReason, type MovementKind } from "@/lib/medicine";
import { getSession } from "./session";

export type BatchDTO = {
  id: string;
  batchNo: string | null;
  qty: number;
  cost: number;
  expiryDate: string | null;
  daysLeft: number | null;
  receivedAt: string;
};

export type MovementDTO = {
  id: string;
  at: string;
  kind: MovementKind;
  change: number;
  by: string | null;
  saleId: string | null;
};

export type MedicineDTO = {
  id: string;
  names: { en: string; am: string | null; om: string | null };
  sku: string | null;
  unit: string;
  price: number;
  cost: number;
  /** Cost of the newest delivery, else the cost typed on the medicine. */
  latestCost: number;
  reorderLevel: number;
  tracksExpiry: boolean;
  active: boolean;
  onHand: number;
  batches: BatchDTO[];
};

export const MOVEMENT_LIMIT = 30;
const ITEM_COLUMNS = "id, name_en, name_am, name_om, sku, unit, price, cost, reorder_level, tracks_expiry, active";

/** One medicine of this business with the batches still holding stock, soonest expiry first (the order they are sold in). */
export async function getMedicine(id: string): Promise<MedicineDTO | null> {
  await getSession();
  const supabase = await createClient();
  const [item, batches, newest] = await Promise.all([
    supabase.from("items").select(ITEM_COLUMNS).eq("id", id).maybeSingle(),
    supabase
      .from("stock_batches")
      .select("id, batch_no, qty, cost, expiry_date, received_at")
      .eq("item_id", id)
      .gt("qty", 0)
      .order("expiry_date", { ascending: true, nullsFirst: false })
      .order("received_at", { ascending: true })
      .limit(500),
    supabase
      .from("stock_batches")
      .select("cost")
      .eq("item_id", id)
      .gt("cost", 0)
      .order("received_at", { ascending: false })
      .limit(1),
  ]);
  if (item.error || batches.error || newest.error) throw new Error("medicine_failed");
  const i = item.data;
  if (!i) return null;
  const today = addisToday();
  const list = batches.data.map((b) => ({
    id: b.id,
    batchNo: b.batch_no,
    qty: Number(b.qty),
    cost: Number(b.cost),
    expiryDate: b.expiry_date,
    daysLeft: b.expiry_date ? daysBetween(b.expiry_date, today) : null,
    receivedAt: b.received_at,
  }));
  return {
    id: i.id,
    names: { en: i.name_en ?? "", am: i.name_am, om: i.name_om },
    sku: i.sku,
    unit: i.unit ?? "",
    price: Number(i.price ?? 0),
    cost: Number(i.cost ?? 0),
    latestCost: Number(newest.data[0]?.cost ?? i.cost ?? 0),
    reorderLevel: Number(i.reorder_level ?? 0),
    tracksExpiry: Boolean(i.tracks_expiry),
    active: i.active !== false,
    onHand: Math.round(list.reduce((sum, b) => sum + b.qty, 0) * 1000) / 1000,
    batches: list,
  };
}

export async function memberNames(): Promise<Map<string, string>> {
  const supabase = await createClient();
  // read-ok: only the names beside the figures; a line without one stays right.
  const { data } = await supabase.from("profiles").select("user_id, full_name");
  return new Map((data ?? []).map((p) => [p.user_id, p.full_name ?? ""]));
}

/** The last things that happened to this medicine's stock, newest first. */
export async function listMovements(itemId: string): Promise<MovementDTO[]> {
  await getSession();
  const supabase = await createClient();
  const [{ data, error }, names] = await Promise.all([
    supabase
      .from("stock_movements")
      .select("id, type, qty, reason, ref_table, ref_id, user_id, created_at")
      .eq("item_id", itemId)
      .order("created_at", { ascending: false })
      .limit(MOVEMENT_LIMIT),
    memberNames(),
  ]);
  if (error) throw new Error("movements_failed");
  return data.map((m) => ({
    id: m.id,
    at: m.created_at ?? "",
    ...describeMovement({ type: m.type, qty: Number(m.qty), reason: m.reason }),
    by: (m.user_id && names.get(m.user_id)) || null,
    saleId: m.ref_table === "sales" ? m.ref_id : null,
  }));
}

export type PriceChangeDTO = { at: string; from: number; to: number; by: string | null };

/** Selling-price changes from the change log. The database lets only owners and managers read it. */
export async function listPriceChanges(itemId: string): Promise<PriceChangeDTO[]> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return [];
  const supabase = await createClient();
  const [{ data, error }, names] = await Promise.all([
    supabase
      .from("audit_log")
      .select("created_at, user_id, before, after")
      .eq("table_name", "items")
      .eq("row_id", itemId)
      .eq("action", "UPDATE")
      .order("created_at", { ascending: false })
      .limit(100),
    memberNames(),
  ]);
  if (error || !data) return [];
  return priceChanges(data)
    .slice(0, 10)
    .map((c) => ({ at: c.at, from: c.from, to: c.to, by: (c.userId && names.get(c.userId)) || null }));
}

export type ItemUpdate = {
  id: string;
  nameEn: string;
  nameAm?: string;
  nameOm?: string;
  sku?: string;
  unit: string;
  price: number;
  cost: number;
  reorderLevel: number;
  tracksExpiry: boolean;
};

async function onHandOf(itemId: string): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("stock_batches").select("qty").eq("item_id", itemId).gt("qty", 0).limit(1000);
  if (error) return null;
  return data.reduce((sum, b) => sum + Number(b.qty), 0);
}

/**
 * Changes a medicine. The unit is fixed while there is stock: 100 tablets must not become 100 strips.
 * Prices on past sales stay as they were (each sale line keeps its own price).
 */
export async function updateItem(
  input: ItemUpdate,
): Promise<{ ok: true } | { ok: false; code: "duplicateSku" | "unitLocked" | "notFound" | "generic" }> {
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase.from("items").select("unit").eq("id", input.id).maybeSingle();
  if (readError) return { ok: false, code: "generic" };
  if (!current) return { ok: false, code: "notFound" };
  if (current.unit !== input.unit) {
    const onHand = await onHandOf(input.id);
    if (onHand === null) return { ok: false, code: "generic" };
    if (onHand > 0) return { ok: false, code: "unitLocked" };
  }
  const { data, error } = await supabase
    .from("items")
    .update({
      name_en: input.nameEn,
      name_am: input.nameAm ?? null,
      name_om: input.nameOm ?? null,
      sku: input.sku ?? null,
      unit: input.unit,
      price: input.price,
      cost: input.cost,
      reorder_level: input.reorderLevel,
      tracks_expiry: input.tracksExpiry,
    })
    .eq("id", input.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, code: error.code === "23505" ? "duplicateSku" : "generic" };
  return data ? { ok: true } : { ok: false, code: "notFound" };
}

/** Hides a medicine no longer sold, or shows it again. Refused while stock is left, so no money disappears from the totals. */
export async function setItemActive(
  itemId: string,
  active: boolean,
): Promise<{ ok: true } | { ok: false; code: "hasStock" | "notFound" | "generic" }> {
  if (!active) {
    const onHand = await onHandOf(itemId);
    if (onHand === null) return { ok: false, code: "generic" };
    if (onHand > 0) return { ok: false, code: "hasStock" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("items").update({ active }).eq("id", itemId).select("id").maybeSingle();
  if (error) return { ok: false, code: "generic" };
  return data ? { ok: true } : { ok: false, code: "notFound" };
}

export type HiddenItemDTO = { id: string; names: MedicineDTO["names"] };

export async function listHiddenItems(): Promise<HiddenItemDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select("id, name_en, name_am, name_om")
    .eq("active", false)
    .order("name_en")
    .limit(500);
  if (error) throw new Error("hidden_items_failed");
  return data.map((i) => ({ id: i.id, names: { en: i.name_en ?? "", am: i.name_am, om: i.name_om } }));
}

/** Sets a batch to what is really on the shelf. Refused when the count moved since the screen was opened. */
export async function adjustBatch(input: {
  itemId: string;
  batchId: string;
  expectedQty: number;
  newQty: number;
  reason: AdjustReason;
}): Promise<{ ok: true } | { ok: false; code: "changed" | "forbidden" | "generic" }> {
  const supabase = await createClient();
  const { data: batch, error: readError } = await supabase
    .from("stock_batches")
    .select("qty")
    .eq("id", input.batchId)
    .eq("item_id", input.itemId)
    .maybeSingle();
  if (readError) return { ok: false, code: "generic" };
  if (!batch || Number(batch.qty) !== input.expectedQty) return { ok: false, code: "changed" };
  const { error } = await supabase.rpc("adjust_stock", {
    p_batch: input.batchId,
    p_new_qty: input.newQty,
    p_reason: input.reason,
  });
  if (!error) return { ok: true };
  return { ok: false, code: error.message === "not_allowed" ? "forbidden" : "generic" };
}
