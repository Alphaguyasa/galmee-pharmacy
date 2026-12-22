"use server";

import { revalidatePath } from "next/cache";
import type { ReturnErrorCode } from "@/lib/sale-return";
import { returnSale } from "@/server/dal/returns";
import { getSession } from "@/server/dal/session";
import { saleReturnSchema } from "@/server/validation";

/** Takes a sale back, all of it or some lines. Owner and managers; the database checks the same. */
export async function takeSaleBack(input: unknown): Promise<{ ok: true } | { ok: false; code: ReturnErrorCode }> {
  const parsed = saleReturnSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: parsed.error.issues.some((i) => i.path[0] === "reason") ? "reasonRequired" : "generic" };
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return { ok: false, code: "notAllowed" };
  const result = await returnSale(parsed.data);
  if (result.ok) for (const path of ["/", "/stock", "/customers", "/reports", `/sales/${parsed.data.saleId}`]) revalidatePath(path);
  return result;
}
