"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { BirrInput } from "@/components/galmee/birr-input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { changeFor, likelyGiven, parseGiven } from "@/lib/cash-change";
import { formatBirr, formatQty } from "@/lib/format";

/** What the customer hands over and what goes back. For the eye only: nothing of it is recorded with the sale. */
export function CashGiven({ total, locale }: { total: number; locale: Locale }) {
  const t = useTranslations("sell.change");
  const id = useId();
  const [text, setText] = useState("");
  const result = changeFor(total, parseGiven(text));

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{t("given")}</Label>
      <div className="flex flex-wrap gap-2">
        {likelyGiven(total).map((sum) => (
          <button
            key={sum}
            type="button"
            aria-pressed={parseGiven(text) === sum}
            onClick={() => setText(String(sum))}
            className="num h-11 min-w-14 rounded-md border px-3 text-sm font-semibold hover:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-pressed:border-primary aria-pressed:bg-accent"
          >
            {formatQty(sum)}
          </button>
        ))}
      </div>
      <BirrInput id={id} unitLabel={t("birr")} value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`${id}-back`} />
      <p id={`${id}-back`} aria-live="polite" className="text-sm empty:hidden">
        {result === null ? null : "back" in result ? (
          <span className="flex items-baseline justify-between gap-3">
            <span>{t("back")}</span>
            <span className="num text-xl font-bold text-money-in">{formatBirr(result.back, locale)}</span>
          </span>
        ) : (
          <span className="font-semibold text-owed">{t("missing", { amount: formatBirr(result.missing, locale) })}</span>
        )}
      </p>
    </div>
  );
}
