import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { DoseLabelForm } from "@/components/sales/dose-label-form";
import { locales, type Locale } from "@/i18n/config";
import { initialDoseForm } from "@/lib/dose-label-form";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { itemName } from "@/lib/format";
import { listDosePresets, listSaleDoseLabels } from "@/server/dal/dose-labels";
import { getSaleReceipt } from "@/server/dal/receipts";
import { getSession } from "@/server/dal/session";

/** Write (or rewrite) the dose sticker for one medicine of a sale, then print it. */
export default async function DoseLabelPage({ params }: { params: Promise<{ id: string; line: string }> }) {
  const p = await params;
  const ids = z.object({ id: z.uuid(), line: z.uuid() }).safeParse(p);
  if (!ids.success) notFound();
  const { id: saleId, line: lineId } = ids.data;

  const [session, sale, labels, presets, t, locale] = await Promise.all([
    getSession(),
    getSaleReceipt(saleId),
    listSaleDoseLabels(saleId),
    listDosePresets(),
    getTranslations("doseLabel"),
    getLocale() as Promise<Locale>,
  ]);
  const line = sale?.lines.find((l) => l.lineId === lineId);
  if (!sale || !line) notFound();

  const saved = labels.get(lineId) ?? null;
  const initial = initialDoseForm({ saved, customerName: sale.customerName, itemUnit: line.unit, lang: locale });
  // The sticker carries the sale's date and the medicine's name in each language it may be printed in.
  const ethDates = Object.fromEntries(locales.map((l) => [l, formatEthiopianDate(sale.createdAt, l)])) as Record<Locale, string>;
  const drugNames = Object.fromEntries(locales.map((l) => [l, itemName(line.names, l)])) as Record<Locale, string>;

  return (
    <div className="grid max-w-3xl gap-5">
      <div className="grid gap-2">
        <Link href={`/sales/${saleId}`} className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="font-semibold">{drugNames[locale]}</p>
      </div>
      <DoseLabelForm
        saleId={saleId}
        saleLineId={lineId}
        itemId={line.itemId}
        hasSaved={saved !== null}
        initial={initial}
        presets={presets}
        tenantName={session.tenant.name}
        drugNames={drugNames}
        ethDates={ethDates}
      />
    </div>
  );
}
