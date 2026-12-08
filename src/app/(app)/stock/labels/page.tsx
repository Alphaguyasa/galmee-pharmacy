import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { ShelfLabelsScreen } from "@/components/stock/shelf-labels";
import type { Locale } from "@/i18n/config";
import { splitPriced, type LabelItem } from "@/lib/shelf-labels";
import { sellableCatalogue } from "@/server/dal/sales";

export default async function ShelfLabelsPage() {
  const [catalogue, t, locale] = await Promise.all([sellableCatalogue(), getTranslations("shelfLabels"), getLocale() as Promise<Locale>]);
  const { priced, unpriced } = splitPriced(catalogue);
  // Only what a label shows goes to the phone.
  const items: LabelItem[] = priced.map((i) => ({ itemId: i.itemId, names: i.names, sku: i.sku, unit: i.unit, price: i.price }));

  return (
    <div className="grid gap-5">
      <div className="grid gap-2 print:hidden">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <ShelfLabelsScreen items={items} unpriced={unpriced} initialLang={locale} />
    </div>
  );
}
