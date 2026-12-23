"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cleanReason, type VoidResult } from "@/lib/galmee/repayment-void";
import { voidRepayment } from "@/server/dal/repayment-voids";
import { getSession } from "@/server/dal/session";

/** Takes back a repayment written down by mistake. Owner and managers; the database checks the same. */
export async function takeRepaymentBack(paymentId: string, reason: string): Promise<VoidResult> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return { ok: false, problem: "notAllowed" };
  const id = z.uuid().safeParse(paymentId);
  const why = cleanReason(reason);
  if (!id.success) return { ok: false, problem: "notFound" };
  if (!why) return { ok: false, problem: "reason" };
  const result = await voidRepayment(id.data, why);
  if (result.ok) {
    for (const path of ["/", "/customers", "/reports"]) revalidatePath(path);
    revalidatePath("/customers/[id]", "page");
  }
  return result;
}
