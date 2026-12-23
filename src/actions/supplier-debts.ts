"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SupplierError } from "@/lib/supplier-book";
import { mayUseSuppliers, recordSupplierEntry, strikeOutSupplierEntry } from "@/server/dal/supplier-debts";
import { supplierEntrySchema } from "@/server/validation";

export type SupplierDebtState = { error: SupplierError } | undefined;

const FIELD_ERRORS: Record<string, SupplierError> = { amount: "errorAmount", day: "errorDay", due: "errorDue" };

/** Goods taken on credit, or money paid to a supplier. */
export async function saveSupplierEntry(_prev: SupplierDebtState, formData: FormData): Promise<SupplierDebtState> {
  if (!(await mayUseSuppliers())) return { error: "errorRole" };
  const parsed = supplierEntrySchema.safeParse(Object.fromEntries(["supplier", "kind", "clientRef", "amount", "day", "due", "method", "note"].map((k) => [k, formData.get(k) ?? ""])));
  if (!parsed.success) return { error: FIELD_ERRORS[String(parsed.error.issues[0]?.path[0])] ?? "errorSave" };
  const saved = await recordSupplierEntry(parsed.data);
  if (!saved.ok) return { error: saved.error };
  revalidatePath("/stock/suppliers", "layout");
  redirect(`/stock/suppliers/${parsed.data.supplier}`);
}

/** A wrong line is struck out with a reason; it stays in the book. */
export async function strikeOutEntry(_prev: SupplierDebtState, formData: FormData): Promise<SupplierDebtState> {
  if (!(await mayUseSuppliers())) return { error: "errorRole" };
  const [supplier, entry] = [z.uuid().safeParse(formData.get("supplier")), z.uuid().safeParse(formData.get("entry"))];
  if (!supplier.success || !entry.success) return { error: "errorSave" };
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  if (reason.length < 3) return { error: "errorReason" };
  const saved = await strikeOutSupplierEntry(entry.data, reason);
  if (!saved.ok) return { error: saved.error };
  revalidatePath("/stock/suppliers", "layout");
  redirect(`/stock/suppliers/${supplier.data}`);
}
