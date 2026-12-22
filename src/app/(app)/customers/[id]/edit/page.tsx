import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { CustomerForm } from "@/components/customers/customer-form";
import { getCustomerDetails } from "@/server/dal/customers";
import { getSession } from "@/server/dal/session";

/** Correct a customer's name or phone, or change the credit limit (owner and managers). */
export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const [{ profile }, customer, t] = await Promise.all([getSession(), getCustomerDetails(parsed.data), getTranslations("customers")]);
  if (!customer) notFound();
  if (profile.role !== "owner" && profile.role !== "manager") redirect(`/customers/${customer.id}`);
  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-1">
        <Link href={`/customers/${customer.id}`} className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("backToCustomer")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("editTitle")}</h1>
      </div>
      <CustomerForm customer={customer} />
    </div>
  );
}
