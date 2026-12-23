import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { takeRepaymentBack } from "@/actions/repayment-void";
import { RepaymentVoidForm } from "@/components/galmee/repayment-void-form";
import type { Locale } from "@/i18n/config";
import { addisToday, formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import { voidStrings } from "@/lib/galmee/repayment-void";
import { getCustomer } from "@/server/dal/customers";
import { getRepayment, getStatementMarks } from "@/server/dal/repayment-voids";
import { getSession } from "@/server/dal/session";

/** One repayment, and the way to take it back when it was written down by mistake (owner and managers). */
export default async function RepaymentPage({ params }: { params: Promise<{ id: string; payment: string }> }) {
  const parsed = z.object({ id: z.uuid(), payment: z.uuid() }).safeParse(await params);
  if (!parsed.success) notFound();
  const { id, payment } = parsed.data;
  const [{ profile }, customer, repayment, marks, t, tm, locale] = await Promise.all([
    getSession(), getCustomer(id), getRepayment(id, payment), getStatementMarks(id), getTranslations("customers"), getTranslations("reports.methods"), getLocale() as Promise<Locale>,
  ]);
  if (!customer || !repayment || !marks) notFound();
  if (profile.role !== "owner" && profile.role !== "manager") redirect(`/customers/${id}`);
  const s = voidStrings(locale);

  return (
    <div className="grid max-w-md gap-5">
      <div className="grid gap-1">
        <Link href={`/customers/${id}`} className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          {t("backToCustomer")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{s.title}</h1>
        <p>{s.lead}</p>
      </div>
      <div className="grid gap-1 rounded-md border bg-card p-4">
        <p className="font-semibold break-words">{customer.name}</p>
        <p className="num text-2xl font-bold">{formatBirr(repayment.amount, locale)}</p>
        <p className="num text-sm break-words text-muted-foreground">
          {[formatEthiopianDate(repayment.at, locale), tm(repayment.method), repayment.reference, repayment.by].filter(Boolean).join(" · ")}
        </p>
      </div>
      {addisToday(new Date(repayment.at)) !== addisToday() ? <p className="rounded-md bg-warn/10 p-3 text-sm font-semibold text-warn">{s.otherDay}</p> : null}
      <RepaymentVoidForm lang={locale} paymentId={repayment.id} backHref={`/customers/${id}`} onVoid={takeRepaymentBack} />
    </div>
  );
}
