"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatAddisTime, formatBirr, itemName } from "@/lib/format";
import { saleTotal, type HeldSale } from "@/lib/till-memory";

/** The sales put aside on this phone: tap one to carry on with it, or drop it (asked once more). */
export function HeldSales({
  held,
  locale,
  disabled,
  onOpen,
  onDrop,
}: {
  held: readonly HeldSale[];
  locale: Locale;
  disabled: boolean;
  onOpen: (index: number) => void;
  onDrop: (index: number) => void;
}) {
  const t = useTranslations("sell");
  const [asking, setAsking] = useState<string | null>(null);
  if (held.length === 0) return null;

  return (
    <section aria-label={t("heldTitle", { count: held.length })} className="grid gap-2 rounded-md bg-band p-3">
      <h3 className="text-sm font-semibold">{t("heldTitle", { count: held.length })}</h3>
      <ul className="grid gap-2">
        {held.map((h, i) => {
          const time = formatAddisTime(new Date(h.at).toISOString(), locale);
          const names = h.sale.lines.map((l) => itemName(l.item.names, locale)).join(", ");
          const key = h.sale.clientRef;
          return (
            <li key={key} className="grid gap-2 rounded-md border bg-card">
              <div className="flex items-center">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setAsking(null);
                    onOpen(i);
                  }}
                  className="grid min-h-12 min-w-0 flex-1 gap-0.5 rounded-md px-3 py-2 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed"
                >
                  <span className="num flex items-baseline justify-between gap-3 font-semibold">
                    <span>{time}</span>
                    <span className="whitespace-nowrap">{formatBirr(saleTotal(h.sale.lines), locale)}</span>
                  </span>
                  <span className="line-clamp-2 text-sm break-words text-muted-foreground">{names}</span>
                </button>
                <Button type="button" variant="ghost" size="icon" disabled={disabled} aria-expanded={asking === key} aria-label={t("heldDrop", { time })} onClick={() => setAsking(asking === key ? null : key)}>
                  <Trash2 className="size-5" aria-hidden />
                </Button>
              </div>
              {asking === key ? (
                <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2 text-sm">
                  <span className="flex-1">{t("heldDropAsk")}</span>
                  <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setAsking(null)}>
                    {t("heldKeep")}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="min-h-11"
                    onClick={() => {
                      setAsking(null);
                      onDrop(i);
                    }}
                  >
                    {t("heldDropYes")}
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
