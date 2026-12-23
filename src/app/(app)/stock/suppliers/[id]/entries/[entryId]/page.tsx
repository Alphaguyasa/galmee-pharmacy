import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { SupplierScreen, supplierOr404 } from "@/components/stock/supplier-book";
import { StrikeOutForm } from "@/components/stock/supplier-debt-forms";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";

/** A line written down by mistake: struck out with a reason, never erased. */
export default async function StrikeOutPage({ params }: { params: Promise<{ id: string; entryId: string }> }) {
  const { id, entryId } = await params;
  const [t, supplier, locale] = await Promise.all([getTranslations("supplierDebts"), supplierOr404(id), getLocale() as Promise<Locale>]);
  const entry = supplier.entries.find((e) => e.id === entryId);
  if (!entry || entry.voidReason !== null) notFound();
  return (
    <SupplierScreen supplier={supplier} title={t("strikeOutTitle")}>
      <div className="grid gap-1 rounded-md border bg-card p-4">
        <p className="font-bold">{t(entry.kind)}</p>
        <p className="num text-2xl font-bold">{formatBirr(entry.amount, locale)}</p>
        <p className="text-sm break-words text-muted-foreground">{[formatEthiopianDate(entry.day, locale), entry.note].filter(Boolean).join(" · ")}</p>
      </div>
      <p>{t("strikeOutHint")}</p>
      <StrikeOutForm supplierId={supplier.id} entryId={entry.id} />
    </SupplierScreen>
  );
}
