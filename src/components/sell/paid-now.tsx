"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { BirrInput } from "@/components/galmee/birr-input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/format";
import { parseAmount } from "@/lib/offline-repayment";

const METHODS = ["cash", "telebirr", "cbe_birr", "bank"] as const;
export type PaidMethod = (typeof METHODS)[number];
export const isPaidMethod = (m: unknown): m is PaidMethod => (METHODS as readonly unknown[]).includes(m);

/** On a credit sale: what the customer pays at once. The rest, shown as it is typed, goes on credit. */
export function PaidNow({
  total,
  text,
  method,
  disabled,
  locale,
  onText,
  onMethod,
}: {
  total: number;
  text: string;
  method: PaidMethod;
  disabled: boolean;
  locale: Locale;
  onText: (text: string) => void;
  onMethod: (method: PaidMethod) => void;
}) {
  const t = useTranslations("sell");
  const tMethods = useTranslations("customers.methods");
  const id = useId();
  const paid = parseAmount(text);
  const rest = paid === null ? null : Math.round((total - paid) * 100) / 100;

  return (
    <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-x-3 gap-y-1.5">
      <Label htmlFor={`${id}-amount`}>{t("paidNow.label")}</Label>
      <Label htmlFor={`${id}-method`}>{t("paidNow.how")}</Label>
      <BirrInput id={`${id}-amount`} unitLabel={t("paidNow.birr")} disabled={disabled} value={text} onChange={(e) => onText(e.target.value)} aria-describedby={`${id}-rest`} />
      <select
        id={`${id}-method`}
        className="h-12 w-full rounded-md border bg-background px-3"
        disabled={disabled}
        value={method}
        onChange={(e) => isPaidMethod(e.target.value) && onMethod(e.target.value)}
      >
        {METHODS.map((m) => (
          <option key={m} value={m}>
            {tMethods(m)}
          </option>
        ))}
      </select>
      <p id={`${id}-rest`} aria-live="polite" className="num col-span-2 text-sm empty:hidden">
        {text.trim() === "" ? null : rest === null ? (
          <span className="font-semibold text-owed">{t("paidNow.wrong")}</span>
        ) : rest > 0 ? (
          t("paidNow.rest", { amount: formatBirr(rest, locale) })
        ) : (
          <span className="font-semibold text-owed">{t("errorpaidInFull")}</span>
        )}
      </p>
    </div>
  );
}
