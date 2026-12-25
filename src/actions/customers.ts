"use server";

import { typedNumber } from "@/lib/galmee/typed-number";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createCustomer, recordRepayment, updateCustomer, type CustomerSaveResult, type RepaymentResult } from "@/server/dal/customers";
import { getSession } from "@/server/dal/session";
import { customerSchema, repaymentSchema } from "@/server/validation";

export type CustomerFormState = {
  error?: "errorName" | "errorPhone" | "errorLimit" | "errorNotes" | "errorGeneric" | "errorPhoneTaken" | "errorSameName";
  /** Who already has the phone or the name, for a link to that customer. */
  other?: { id: string; name: string };
};

function readCustomer(formData: FormData) {
  const limitText = String(formData.get("creditLimit") ?? "").trim();
  const parsed = customerSchema.safeParse({
    name: formData.get("name") ?? "",
    phone: formData.get("phone") ?? "",
    creditLimit: limitText === "" ? undefined : (typedNumber(limitText) ?? Number.NaN),
    notes: formData.get("notes") ?? "",
  });
  if (parsed.success) return { ok: true, data: parsed.data } as const;
  const field = parsed.error.issues[0]?.path[0];
  return { ok: false, error: field === "phone" ? "errorPhone" : field === "creditLimit" ? "errorLimit" : field === "notes" ? "errorNotes" : "errorName" } as const;
}

const refused = (r: Exclude<CustomerSaveResult, { ok: true }>): CustomerFormState =>
  r.code === "generic" ? { error: "errorGeneric" } : { error: r.code === "phoneTaken" ? "errorPhoneTaken" : "errorSameName", other: r.other };

export async function addCustomer(_prev: CustomerFormState, formData: FormData): Promise<CustomerFormState> {
  const read = readCustomer(formData);
  if (!read.ok) return { error: read.error };
  await getSession();
  const result = await createCustomer(read.data);
  if (!result.ok) return refused(result);
  revalidatePath("/customers");
  redirect(`/customers/${result.id}`);
}

/** Owner and managers: the name, phone, credit limit and note of a customer. */
export async function editCustomer(id: string, _prev: CustomerFormState, formData: FormData): Promise<CustomerFormState> {
  if (!z.uuid().safeParse(id).success) return { error: "errorGeneric" };
  const read = readCustomer(formData);
  if (!read.ok) return { error: read.error };
  const result = await updateCustomer(id, read.data);
  if (!result.ok) return refused(result);
  for (const path of ["/customers", `/customers/${id}`, "/sell"]) revalidatePath(path);
  redirect(`/customers/${id}`);
}

export async function repay(input: unknown): Promise<RepaymentResult> {
  const parsed = repaymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic" };
  await getSession();
  const result = await recordRepayment(parsed.data);
  if (result.ok) {
    revalidatePath("/customers");
    revalidatePath(`/customers/${parsed.data.customerId}`);
  }
  return result;
}
