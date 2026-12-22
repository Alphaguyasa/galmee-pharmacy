import Link from "next/link";
import { Undo2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatAddisTime, formatBirr, formatQty, itemName } from "@/lib/format";
import { openQty } from "@/lib/sale-return";
import { cn } from "@/lib/utils";
import type { SaleReceiptDTO } from "@/server/dal/receipts";
import type { SaleReturnsDTO } from "@/server/dal/returns";

/** Under a sale's receipt: what was brought back of it, and the way to take it back (owner and managers). */
export async function SaleReturns({ sale, back, canReturn }: { sale: SaleReceiptDTO; back: SaleReturnsDTO; canReturn: boolean }) {
  const [t, tMethods, locale] = await Promise.all([getTranslations("saleReturn"), getTranslations("reports.methods"), getLocale() as Promise<Locale>]);
  const left = sale.lines.some((l) => openQty({ qty: l.qty, returned: back.returnedByLine.get(l.lineId) ?? 0 }) > 0);
  if (back.returns.length === 0 && !canReturn) return null;
  const nameOf = new Map(sale.lines.map((l) => [l.lineId, itemName(l.names, locale)]));

  return (
    <section aria-labelledby="returns" className="grid gap-3">
      <h2 id="returns" className="text-lg font-bold">{back.returns.length > 0 ? t("returnedTitle") : t("wrongTitle")}</h2>
      {back.returns.length > 0 ? (
        <ul className="grid">
          {back.returns.map((r) => (
            <li key={r.id} className="grid gap-1 border-b py-3 text-sm">
              <span className="num flex items-baseline justify-between gap-3">
                <span className="font-semibold">{formatEthiopianDate(r.at, locale)} · {formatAddisTime(r.at, locale)}</span>
                <span className="font-semibold whitespace-nowrap">{formatBirr(r.total, locale)}</span>
              </span>
              <span className="num break-words">{r.lines.map((l) => `${nameOf.get(l.lineId) ?? ""} × ${formatQty(l.qty)}`).join(", ")}</span>
              <span className="num break-words text-muted-foreground">
                {[
                  r.reason,
                  r.moneyBack > 0 && r.method ? t("gave", { amount: formatBirr(r.moneyBack, locale), method: tMethods(r.method) }) : null,
                  r.offDebt > 0 ? t("tookOffDebt", { amount: formatBirr(r.offDebt, locale) }) : null,
                  t(r.restocked ? "wentBack" : "notBack"),
                  r.by,
                ].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {canReturn && left ? (
        <Link href={`/sales/${sale.saleId}/return`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "justify-self-start")}>
          <Undo2 aria-hidden />
          {t("take")}
        </Link>
      ) : null}
    </section>
  );
}
