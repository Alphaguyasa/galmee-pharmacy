import "server-only";
import { sameName } from "@/lib/same-name";
import { createClient } from "@/lib/supabase/server";
import { chunks, readPages } from "@/lib/read-pages";
import { getSession } from "./session";
import { itemNameKey, type ImportItem } from "@/lib/item-import";
import type { HistoryOrder } from "@/lib/supplier-history";
import {
  orderTotals,
  sortOrders,
  type OrderLineFigures,
  type OrderStatus,
  type OrderTotals,
  type ReceiveLine,
} from "@/lib/purchase-orders";

export type SupplierDTO = { id: string; name: string };
export type ReceivableItemDTO = {
  id: string;
  names: { en: string; am: string | null; om: string | null };
  sku: string | null;
  unit: string;
  cost: number;
  price: number;
  tracksExpiry: boolean;
};
export type DeliveryLine = {
  itemId: string;
  qty: number;
  unitCost: number;
  batchNo?: string;
  expiryDate?: string;
};
export type DeliveryResult =
  | { ok: true }
  | { ok: false; code: "expired" | "expiryRequired" | "forbidden" | "notFound" | "generic" };

const DELIVERY_ERRORS: Record<string, Exclude<DeliveryResult, { ok: true }>["code"]> = {
  already_expired: "expired",
  expiry_required: "expiryRequired",
  owner_or_manager_only: "forbidden",
  supplier_not_found: "notFound",
  item_not_found: "notFound",
};

export async function listSuppliers(): Promise<SupplierDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_suppliers")
    .select("id, name")
    .eq("active", true)
    .order("name")
    .limit(500);
  if (error) throw new Error("suppliers_failed");
  return data;
}

export async function listReceivableItems(): Promise<ReceivableItemDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("items")
        .select("id, name_en, name_am, name_om, sku, unit, cost, price, tracks_expiry")
        .eq("active", true)
        .order("name_en")
        .order("id")
        .range(from, to),
    10_000,
  );
  return rows.map((row) => ({
    id: row.id,
    names: { en: row.name_en, am: row.name_am, om: row.name_om },
    sku: row.sku,
    unit: row.unit,
    cost: row.cost,
    price: Number(row.price ?? 0),
    tracksExpiry: row.tracks_expiry,
  }));
}

export async function createSupplier(input: {
  name: string;
  phone?: string;
}): Promise<{ ok: true; supplier: SupplierDTO } | { ok: false; code: "duplicate" | "generic" }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_suppliers")
    .insert({ name: input.name, phone: input.phone || null })
    .select("id, name")
    .single();
  if (error) return { ok: false, code: error.code === "23505" ? "duplicate" : "generic" };
  return { ok: true, supplier: data };
}

export type SupplierDetailDTO = { id: string; name: string; phone: string | null; notes: string | null; active: boolean };

/** Every supplier, hidden ones too, for the suppliers screen. */
export async function listAllSuppliers(): Promise<SupplierDetailDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_suppliers")
    .select("id, name, phone, notes, active")
    .order("name")
    .limit(500);
  if (error) throw new Error("suppliers_failed");
  return data;
}

/**
 * Edits a supplier or hides it from the order and delivery forms. Suppliers are never deleted:
 * old orders and deliveries still point at them. Row-level security lets only owners and
 * managers of this business change the row; zero rows back means it is not theirs or gone.
 */
export async function updateSupplier(input: {
  id: string;
  name: string;
  phone?: string;
  notes?: string;
  active: boolean;
}): Promise<{ ok: true; supplier: SupplierDetailDTO } | { ok: false; code: "duplicate" | "notFound" | "generic" }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_suppliers")
    .update({ name: input.name, phone: input.phone || null, notes: input.notes || null, active: input.active })
    .eq("id", input.id)
    .select("id, name, phone, notes, active")
    .maybeSingle();
  if (error) return { ok: false, code: error.code === "23505" ? "duplicate" : "generic" };
  if (!data) return { ok: false, code: "notFound" };
  return { ok: true, supplier: data };
}

export async function createItem(input: {
  nameEn: string;
  nameAm?: string;
  nameOm?: string;
  sku?: string;
  unit: string;
  price: number;
  cost: number;
  reorderLevel: number;
  tracksExpiry: boolean;
}): Promise<{ ok: true } | { ok: false; code: "duplicateSku" | "exists" | "generic" }> {
  const supabase = await createClient();
  // Sent again after a lost answer it would be there twice. The same name with another code or unit is another medicine.
  const same = await supabase.from("items").select("name_en, sku, unit").ilike("name_en", input.nameEn.trim().replace(/[\\%_]/g, "\\$&").replace(/\s+/g, "%")).limit(50);
  if (same.error) return { ok: false, code: "generic" };
  if (same.data.some((i) => sameName(i.name_en, input.nameEn) && (i.sku ?? "") === (input.sku ?? "") && i.unit === input.unit)) return { ok: false, code: "exists" };
  const { error } = await supabase.from("items").insert({
    name_en: input.nameEn,
    name_am: input.nameAm ?? null,
    name_om: input.nameOm ?? null,
    sku: input.sku ?? null,
    unit: input.unit,
    price: input.price,
    cost: input.cost,
    reorder_level: input.reorderLevel,
    tracks_expiry: input.tracksExpiry,
  });
  if (!error) return { ok: true };
  return { ok: false, code: error.code === "23505" ? "duplicateSku" : "generic" };
}

/** Codes (lower-case) and names already used in this business, so an import reports clashes before saving. */
export async function listKnownItems(): Promise<{ skus: Set<string>; names: Set<string> }> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) => supabase.from("items").select("sku, name_en, unit").order("id").range(from, to),
    20_000,
  );
  return { skus: new Set(rows.flatMap((r) => (r.sku ? [r.sku.toLowerCase()] : []))), names: new Set(rows.map((r) => itemNameKey(r.name_en, r.unit))) };
}

/** Creates all imported items in one insert: either every row is saved or none is. */
export async function createItems(items: ImportItem[]): Promise<{ ok: true; count: number } | { ok: false; code: "duplicateSku" | "generic" }> {
  const supabase = await createClient();
  const { error } = await supabase.from("items").insert(
    items.map((input) => ({
      name_en: input.nameEn,
      name_am: input.nameAm ?? null,
      name_om: input.nameOm ?? null,
      sku: input.sku ?? null,
      unit: input.unit,
      price: input.price,
      cost: input.cost,
      reorder_level: input.reorderLevel,
      tracks_expiry: input.tracksExpiry,
    })),
  );
  if (!error) return { ok: true, count: items.length };
  return { ok: false, code: error.code === "23505" ? "duplicateSku" : "generic" };
}

export async function recordDelivery(input: {
  supplierId: string;
  clientRef: string;
  lines: DeliveryLine[];
}): Promise<DeliveryResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("ph_receive_delivery", {
    p_supplier: input.supplierId,
    p_client_ref: input.clientRef,
    p_lines: input.lines.map((line) => ({
      item_id: line.itemId,
      qty: line.qty,
      unit_cost: line.unitCost,
      batch_no: line.batchNo ?? null,
      expiry_date: line.expiryDate ?? null,
    })),
  });
  if (!error) return { ok: true };
  return { ok: false, code: DELIVERY_ERRORS[error.message] ?? "generic" };
}

// ---------------------------------------------------------------------------
// Purchase orders: order from a supplier now, receive the goods when they arrive.

export type OrderSummaryDTO = {
  id: string;
  supplierName: string;
  status: OrderStatus;
  expectedDate: string | null;
  createdAt: string;
  receivedAt: string | null;
  totals: OrderTotals;
};

export type OrderLineDTO = {
  id: string;
  itemId: string;
  names: { en: string; am: string | null; om: string | null };
  unit: string;
  tracksExpiry: boolean;
  qty: number;
  receivedQty: number;
  unitCost: number;
  /** Selling price today. */
  price: number;
  batchNo: string | null;
  expiryDate: string | null;
};

export type OrderDetailDTO = Omit<OrderSummaryDTO, "totals"> & {
  notes: string | null;
  /** The supplier's phone as saved on the suppliers screen, for the "send the order" links. */
  supplierId: string;
  supplierPhone: string | null;
  totals: OrderTotals;
  lines: OrderLineDTO[];
};

export type OrderLineInput = { itemId: string; qty: number; unitCost: number };

export type PlaceOrderResult =
  | { ok: true; orderId: string }
  | { ok: false; code: "forbidden" | "notFound" | "generic" };

export type ReceiveOrderResult =
  | { ok: true; received: number }
  | {
      ok: false;
      code: "expired" | "expiryRequired" | "overReceipt" | "cancelled" | "changed" | "forbidden" | "notFound" | "generic";
    };

const ORDER_ERRORS: Record<string, Exclude<ReceiveOrderResult, { ok: true }>["code"]> = {
  already_expired: "expired",
  expiry_required: "expiryRequired",
  over_receipt: "overReceipt",
  po_cancelled: "cancelled",
  owner_or_manager_only: "forbidden",
  supplier_not_found: "notFound",
  item_not_found: "notFound",
  po_not_found: "notFound",
  line_not_found: "notFound",
};

async function supplierNames(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase.from("ph_suppliers").select("id, name").in("id", ids);
  if (error) throw new Error("suppliers_failed");
  return new Map(data.map((s) => [s.id, s.name]));
}

type OrderRow = {
  id: string;
  supplier_id: string;
  status: string;
  expected_date: string | null;
  created_at: string;
  received_at: string | null;
};

/** Orders (newest first, at most `limit`) with their money totals, optionally for one supplier. */
async function loadOrders(limit: number, supplierId?: string): Promise<{ order: OrderRow; totals: OrderTotals }[]> {
  const supabase = await createClient();
  let query = supabase
    .from("ph_purchase_orders")
    .select("id, supplier_id, status, expected_date, created_at, received_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (supplierId) query = query.eq("supplier_id", supplierId);
  const { data: orders, error } = await query;
  if (error) throw new Error("orders_failed");
  if (orders.length === 0) return [];

  const lines = (
    await Promise.all(
      chunks(orders.map((o) => o.id)).map((ids) =>
        readPages(
          (from, to) =>
            supabase.from("ph_purchase_lines").select("po_id, qty, received_qty, unit_cost").in("po_id", ids).order("id").range(from, to),
          50_000,
        ),
      ),
    )
  ).flatMap((r) => r.rows);

  const byOrder = new Map<string, OrderLineFigures[]>();
  for (const line of lines) {
    const list = byOrder.get(line.po_id) ?? [];
    list.push({ qty: Number(line.qty), receivedQty: Number(line.received_qty), unitCost: Number(line.unit_cost) });
    byOrder.set(line.po_id, list);
  }
  return orders.map((o) => ({ order: o, totals: orderTotals(byOrder.get(o.id) ?? []) }));
}

/** The 100 latest orders with their money totals; waiting orders first. */
export async function listPurchaseOrders(): Promise<OrderSummaryDTO[]> {
  await getSession();
  const rows = await loadOrders(100);
  if (rows.length === 0) return [];
  const names = await supplierNames([...new Set(rows.map((r) => r.order.supplier_id))]);

  return sortOrders(
    rows.map(({ order: o, totals }) => ({
      id: o.id,
      supplierName: names.get(o.supplier_id) ?? "",
      status: o.status as OrderStatus,
      expectedDate: o.expected_date,
      createdAt: o.created_at,
      receivedAt: o.received_at,
      totals,
    })),
  );
}

/** Orders for the supplier history (the 1000 latest, or one supplier's 300 latest), newest first. */
export async function listHistoryOrders(supplierId?: string): Promise<HistoryOrder[]> {
  await getSession();
  const rows = await loadOrders(supplierId ? 300 : 1000, supplierId);
  return rows.map(({ order: o, totals }) => ({
    id: o.id,
    supplierId: o.supplier_id,
    status: o.status as OrderStatus,
    expectedDate: o.expected_date,
    createdAt: o.created_at,
    receivedAt: o.received_at,
    totals,
  }));
}

/** One order with its lines, or null when it does not exist in this business. */
export async function getPurchaseOrder(id: string): Promise<OrderDetailDTO | null> {
  await getSession();
  const supabase = await createClient();
  const { data: order, error } = await supabase
    .from("ph_purchase_orders")
    .select("id, supplier_id, status, expected_date, notes, created_at, received_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("order_failed");
  if (!order) return null;

  const { data: lines, error: linesError } = await supabase
    .from("ph_purchase_lines")
    .select("id, item_id, qty, received_qty, unit_cost, batch_no, expiry_date, created_at")
    .eq("po_id", id)
    .order("created_at")
    .limit(200);
  if (linesError) throw new Error("order_lines_failed");

  const itemIds = [...new Set(lines.map((l) => l.item_id))];
  const { data: items, error: itemsError } = itemIds.length
    ? await supabase.from("items").select("id, name_en, name_am, name_om, unit, price, tracks_expiry").in("id", itemIds)
    : { data: [], error: null };
  if (itemsError) throw new Error("items_failed");
  const itemById = new Map(items.map((i) => [i.id, i]));
  // read-ok: the order can still be shared without the number.
  const [names, { data: supplier }] = await Promise.all([
    supplierNames([order.supplier_id]),
    supabase.from("ph_suppliers").select("phone").eq("id", order.supplier_id).maybeSingle(),
  ]);

  const detailLines: OrderLineDTO[] = lines.map((l) => {
    const item = itemById.get(l.item_id);
    return {
      id: l.id,
      itemId: l.item_id,
      names: { en: item?.name_en ?? "", am: item?.name_am ?? null, om: item?.name_om ?? null },
      unit: item?.unit ?? "",
      tracksExpiry: item?.tracks_expiry ?? true,
      qty: Number(l.qty),
      receivedQty: Number(l.received_qty),
      unitCost: Number(l.unit_cost),
      price: Number(item?.price ?? 0),
      batchNo: l.batch_no,
      expiryDate: l.expiry_date,
    };
  });

  return {
    id: order.id,
    supplierName: names.get(order.supplier_id) ?? "",
    supplierId: order.supplier_id,
    supplierPhone: supplier?.phone ?? null,
    status: order.status as OrderStatus,
    expectedDate: order.expected_date,
    notes: order.notes,
    createdAt: order.created_at,
    receivedAt: order.received_at,
    totals: orderTotals(detailLines),
    lines: detailLines,
  };
}

/** Creates the order through ph_create_purchase_order; the same clientRef returns the first order. */
export async function createPurchaseOrder(input: {
  supplierId: string;
  clientRef: string;
  expectedDate?: string;
  lines: OrderLineInput[];
}): Promise<PlaceOrderResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ph_create_purchase_order", {
    p_supplier: input.supplierId,
    p_client_ref: input.clientRef,
    p_expected: input.expectedDate,
    p_lines: input.lines.map((line) => ({ item_id: line.itemId, qty: line.qty, unit_cost: line.unitCost })),
  });
  if (!error && data) return { ok: true, orderId: data };
  const code = error ? ORDER_ERRORS[error.message] : undefined;
  return { ok: false, code: code === "forbidden" || code === "notFound" ? code : "generic" };
}

/**
 * Receives the given lines through ph_receive_purchase_order. `seen` is the received quantity
 * of each line as the form showed it: if any line changed since (a retry after a lost reply,
 * or someone else received it), nothing is sent, so the same goods are never counted twice.
 */
export async function receivePurchaseOrder(input: {
  orderId: string;
  seen: Record<string, number>;
  lines: ReceiveLine[];
}): Promise<ReceiveOrderResult> {
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from("ph_purchase_lines")
    .select("id, received_qty")
    .eq("po_id", input.orderId)
    .limit(200);
  if (readError) return { ok: false, code: "generic" };
  const now = new Map(current.map((l) => [l.id, Number(l.received_qty)]));
  for (const line of input.lines) {
    if (!now.has(line.lineId)) return { ok: false, code: "notFound" };
    if (now.get(line.lineId) !== input.seen[line.lineId]) return { ok: false, code: "changed" };
  }

  const { data, error } = await supabase.rpc("ph_receive_purchase_order", {
    p_po: input.orderId,
    p_lines: input.lines.map((line) => ({
      line_id: line.lineId,
      qty: line.qty,
      unit_cost: line.unitCost,
      batch_no: line.batchNo ?? null,
      expiry_date: line.expiryDate ?? null,
    })),
  });
  if (!error) return { ok: true, received: data ?? 0 };
  return { ok: false, code: ORDER_ERRORS[error.message] ?? "generic" };
}

/**
 * Cancels an order nothing has arrived for yet. An order with goods already received keeps
 * its record (those batches are real stock), so only status "ordered" can be cancelled.
 */
export async function cancelPurchaseOrder(id: string): Promise<{ ok: true } | { ok: false; code: "notOpen" | "generic" }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ph_purchase_orders")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("status", "ordered")
    .select("id");
  if (error) return { ok: false, code: "generic" };
  return data.length === 1 ? { ok: true } : { ok: false, code: "notOpen" };
}
