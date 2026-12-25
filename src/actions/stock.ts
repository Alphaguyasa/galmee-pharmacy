"use server";

import { plainNumber } from "@/lib/galmee/typed-number";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  cancelPurchaseOrder,
  createItem,
  createItems,
  createPurchaseOrder,
  createSupplier,
  listKnownItems,
  receivePurchaseOrder,
  recordDelivery,
  type DeliveryResult,
  type PlaceOrderResult,
  type ReceiveOrderResult,
  type SupplierDTO,
  type SupplierDetailDTO,
  updateSupplier,
} from "@/server/dal/purchasing";
import { getSession } from "@/server/dal/session";
import { adjustBatch, setItemActive, updateItem } from "@/server/dal/medicine";
import { setLevel, setPrice } from "@/server/dal/shelf";
import { writeOffExpiredStock } from "@/server/dal/stock";
import { adjustProblem } from "@/lib/medicine";
import { chunks } from "@/lib/read-pages";
import { previewItemImport, type ImportPreview } from "@/lib/item-import";
import {
  adjustBatchSchema,
  deliverySchema,
  itemActiveSchema,
  itemIdSchema,
  itemSchema,
  levelsSchema,
  orderIdSchema,
  priceChangeSchema,
  purchaseOrderSchema,
  receiveOrderSchema,
  shelfCountSchema,
  supplierSchema,
  supplierUpdateSchema,
  writeOffSchema,
} from "@/server/validation";

async function canManageStock() {
  const { profile } = await getSession();
  return profile.role === "owner" || profile.role === "manager";
}

export async function addSupplier(
  input: unknown,
): Promise<{ ok: true; supplier: SupplierDTO } | { ok: false; code: "invalid" | "forbidden" | "duplicate" | "generic" }> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  return createSupplier(parsed.data);
}

/** Owner or manager edits a supplier's name, phone or notes, or hides / shows it again. */
export async function saveSupplier(
  input: unknown,
): Promise<
  { ok: true; supplier: SupplierDetailDTO } | { ok: false; code: "invalid" | "forbidden" | "duplicate" | "notFound" | "generic" }
> {
  const parsed = supplierUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const result = await updateSupplier(parsed.data);
  if (result.ok) {
    revalidatePath("/stock/suppliers");
    revalidatePath("/stock/orders");
  }
  return result;
}

export async function receiveDelivery(input: unknown): Promise<DeliveryResult> {
  const parsed = deliverySchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const result = await recordDelivery(parsed.data);
  if (result.ok) revalidatePath("/stock");
  return result;
}

/** Records an order to a supplier; no stock changes until the goods are received. */
export async function placeOrder(input: unknown): Promise<PlaceOrderResult> {
  const parsed = purchaseOrderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const result = await createPurchaseOrder(parsed.data);
  if (result.ok) revalidatePath("/stock/orders");
  return result;
}

/** Receives what arrived of an order: each line becomes a stock batch. */
export async function receiveOrder(input: unknown): Promise<ReceiveOrderResult> {
  const parsed = receiveOrderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const result = await receivePurchaseOrder(parsed.data);
  if (result.ok) {
    revalidatePath("/stock");
    revalidatePath("/stock/orders");
    revalidatePath(`/stock/orders/${parsed.data.orderId}`);
  }
  return result;
}

/** Cancels an order that nothing has arrived for yet. */
export async function cancelOrder(input: unknown): Promise<{ ok: boolean; code?: "forbidden" | "notOpen" | "generic" }> {
  const parsed = orderIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const result = await cancelPurchaseOrder(parsed.data.orderId);
  if (result.ok) {
    revalidatePath("/stock/orders");
    revalidatePath(`/stock/orders/${parsed.data.orderId}`);
  }
  return result;
}

export type ItemFormState = { error?: "errorName" | "errorNumbers" | "errorForbidden" | "errorDuplicateSku" | "errorItemExists" | "errorUnitLocked" | "errorGeneric" };

/** Blank money fields must fail validation: Number("") would silently become 0. */
function numberField(formData: FormData, name: string): string | number {
  const value = String(formData.get(name) ?? "").trim();
  return value === "" ? Number.NaN : plainNumber(value);
}

function parseItemForm(formData: FormData) {
  return itemSchema.safeParse({
    nameEn: formData.get("nameEn") ?? "",
    nameAm: formData.get("nameAm") ?? "",
    nameOm: formData.get("nameOm") ?? "",
    sku: formData.get("sku") ?? "",
    unit: formData.get("unit") ?? "",
    price: numberField(formData, "price"),
    cost: numberField(formData, "cost"),
    reorderLevel: String(formData.get("reorderLevel") ?? "").trim() === "" ? 0 : numberField(formData, "reorderLevel"),
    tracksExpiry: formData.get("tracksExpiry") === "on",
  });
}

function itemFormError(issues: { path: PropertyKey[] }[]): ItemFormState {
  return { error: issues.some((i) => i.path[0] === "nameEn") ? "errorName" : "errorNumbers" };
}

export async function addItem(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const parsed = parseItemForm(formData);
  if (!parsed.success) return itemFormError(parsed.error.issues);
  if (!(await canManageStock())) return { error: "errorForbidden" };
  const result = await createItem(parsed.data);
  if (!result.ok) return { error: result.code === "duplicateSku" ? "errorDuplicateSku" : result.code === "exists" ? "errorItemExists" : "errorGeneric" };
  revalidatePath("/stock");
  redirect("/stock/receive");
}

/** Owner or manager changes a medicine: names, code, unit, prices, reorder level. */
export async function editItem(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const id = itemIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: "errorGeneric" };
  const parsed = parseItemForm(formData);
  if (!parsed.success) return itemFormError(parsed.error.issues);
  if (!(await canManageStock())) return { error: "errorForbidden" };
  const result = await updateItem({ id: id.data, ...parsed.data });
  if (!result.ok) {
    if (result.code === "duplicateSku") return { error: "errorDuplicateSku" };
    if (result.code === "unitLocked") return { error: "errorUnitLocked" };
    return { error: "errorGeneric" };
  }
  revalidatePath("/stock");
  revalidatePath("/sell");
  redirect(`/stock/${id.data}`);
}

/** Sets one selling price from the price check. */
export async function changePrice(
  input: unknown,
): Promise<{ ok: true } | { ok: false; code: "invalid" | "forbidden" | "changed" | "generic" }> {
  const parsed = priceChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const result = await setPrice(parsed.data);
  // The price check itself is not refreshed, so the saved row stays in view with its new price.
  if (result.ok) {
    revalidatePath("/sell");
    revalidatePath(`/stock/${parsed.data.itemId}`);
  }
  return result;
}

/** Saves the low-stock levels a person agreed to; says which went in. */
export async function saveLevels(input: unknown): Promise<{ ok: boolean; code?: "invalid" | "forbidden" | "changed" | "generic"; saved: string[] }> {
  const parsed = levelsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid", saved: [] };
  if (!(await canManageStock())) return { ok: false, code: "forbidden", saved: [] };
  const saved: string[] = [];
  let changed = false;
  for (const some of chunks(parsed.data.lines, 8)) {
    const results = await Promise.all(some.map(setLevel));
    results.forEach((r, i) => r === "ok" && saved.push(some[i].itemId));
    changed ||= results.includes("changed");
    if (results.includes("failed")) return { ok: false, code: "generic", saved };
  }
  revalidatePath("/stock");
  revalidatePath("/");
  return changed ? { ok: false, code: "changed", saved } : { ok: true, saved };
}

/** Hides a medicine that is no longer sold, or shows it again. */
export async function setMedicineActive(
  input: unknown,
): Promise<{ ok: true } | { ok: false; code: "forbidden" | "hasStock" | "notFound" | "generic" }> {
  const parsed = itemActiveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const result = await setItemActive(parsed.data.itemId, parsed.data.active);
  if (result.ok) {
    revalidatePath("/stock");
    revalidatePath("/sell");
    revalidatePath(`/stock/${parsed.data.itemId}`);
  }
  return result;
}

/** Sets one batch to the count found on the shelf, with the reason kept in the stock history. */
export async function correctBatch(
  input: unknown,
): Promise<{ ok: true } | { ok: false; code: "forbidden" | "changed" | "invalid" | "generic" }> {
  const parsed = adjustBatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid" };
  const { expectedQty, newQty, reason } = parsed.data;
  if (adjustProblem({ from: expectedQty, to: newQty, reason })) return { ok: false, code: "invalid" };
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const result = await adjustBatch(parsed.data);
  if (result.ok || result.code === "changed") {
    revalidatePath("/stock");
    revalidatePath(`/stock/${parsed.data.itemId}`);
  }
  return result;
}

/**
 * Saves the differences of a shelf count, each as a "count" correction. Every batch is checked against the
 * number it was counted from; `saved` says which went in, so the rest can be counted again.
 */
export async function saveShelfCount(
  input: unknown,
): Promise<{ ok: true; saved: string[] } | { ok: false; code: "invalid" | "forbidden" | "changed" | "generic"; saved: string[] }> {
  const parsed = shelfCountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid", saved: [] };
  if (!(await canManageStock())) return { ok: false, code: "forbidden", saved: [] };
  const saved: string[] = [];
  let worst: "changed" | "generic" | null = null;
  // A few at a time: quick on a long count, gentle on the database.
  const lines = parsed.data.lines.filter((l) => l.newQty !== l.expectedQty);
  for (const some of chunks(lines, 5)) {
    const results = await Promise.all(some.map((l) => adjustBatch({ ...l, reason: "count" })));
    results.forEach((r, i) => {
      if (r.ok) saved.push(some[i].batchId);
      else if (r.code !== "changed") worst = "generic";
      else worst ??= "changed";
    });
    if (worst === "generic") break;
  }
  revalidatePath("/stock");
  revalidatePath("/stock/count");
  return worst ? { ok: false, code: worst, saved } : { ok: true, saved };
}

export async function writeOffExpired(input: unknown): Promise<boolean> {
  const parsed = writeOffSchema.safeParse(input);
  if (!parsed.success) return false;
  if (!(await canManageStock())) return false;
  const ok = await writeOffExpiredStock(parsed.data.itemId);
  if (ok) {
    revalidatePath("/stock");
    revalidatePath("/stock/expired");
    revalidatePath(`/stock/${parsed.data.itemId}`);
  }
  return ok;
}

/** A spreadsheet export of 500 rows is far below this; anything bigger is not an item list. */
const IMPORT_MAX_CHARS = 1_000_000;

export type ImportResult =
  | { ok: true; count: number }
  | { ok: false; code: "invalid" | "forbidden" | "nothing" | "changed" | "duplicateSku" | "generic" };

/** Checks an item sheet (CSV text) and says what would be created; saves nothing. */
export async function checkItemImport(text: unknown): Promise<ImportPreview | { ok: false; error: "forbidden" | "tooBig" }> {
  if (typeof text !== "string" || text.length > IMPORT_MAX_CHARS) return { ok: false, error: "tooBig" };
  if (!(await canManageStock())) return { ok: false, error: "forbidden" };
  const known = await listKnownItems();
  return previewItemImport(text, known.skus, known.names);
}

/**
 * Creates the good rows of the sheet. The text is checked again here, never trusted from the
 * browser; `expected` is the count the owner confirmed, so a sheet that changed meanwhile is refused.
 */
export async function importItems(text: unknown, expected: unknown): Promise<ImportResult> {
  if (typeof text !== "string" || text.length > IMPORT_MAX_CHARS || !Number.isInteger(expected)) {
    return { ok: false, code: "invalid" };
  }
  if (!(await canManageStock())) return { ok: false, code: "forbidden" };
  const known = await listKnownItems();
  const preview = previewItemImport(text, known.skus, known.names);
  if (!preview.ok) return { ok: false, code: "invalid" };
  if (preview.items.length === 0) return { ok: false, code: "nothing" };
  if (preview.items.length !== expected) return { ok: false, code: "changed" };
  const result = await createItems(preview.items.map((r) => r.item));
  if (result.ok) revalidatePath("/stock");
  return result;
}
