"use client";

import { useLocale, useTranslations } from "next-intl";
import { PriceRow } from "@/components/stock/price-row";
import type { Locale } from "@/i18n/config";
import { itemName } from "@/lib/format";

export type PriceAlertRow = {
  id: string;
  names: { en: string; am: string | null; om: string | null };
  price: number;
  cost: number;
  suggested: number | null;
};

/** Shown right after a delivery: the prices it made too low, each with a field to set the new one. */
export function PriceAlerts({ rows }: { rows: PriceAlertRow[] }) {
  const t = useTranslations("priceCheck");
  const locale = useLocale() as Locale;
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-2" aria-labelledby="price-alerts">
      <h2 id="price-alerts" className="text-lg font-bold">
        {t("alertTitle")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("alertHint")}</p>
      <ul className="divide-y rounded-md border bg-card">
        {rows.map((r) => (
          <PriceRow key={r.id} id={r.id} name={itemName(r.names, locale)} price={r.price} cost={r.cost} suggested={r.suggested} />
        ))}
      </ul>
    </section>
  );
}
