"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { changePrice } from "@/actions/stock";
import { BirrInput } from "@/components/galmee/birr-input";
import { MarginLine } from "@/components/stock/item-form";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/format";

type ErrorKey = "errorPrice" | "errorChanged" | "errorForbidden" | "errorGeneric";

/** One price that needs a look: what is wrong, the suggested price in one tap, and the field to type another. */
export function PriceRow({
  id,
  name,
  price,
  cost,
  suggested,
}: {
  id: string;
  name: string;
  price: number;
  cost: number;
  suggested: number | null;
}) {
  const t = useTranslations("priceCheck");
  const locale = useLocale() as Locale;
  const [current, setCurrent] = useState(price);
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [pending, startTransition] = useTransition();

  const typed = /^\d{1,8}([.,]\d{1,2})?$/.test(text.trim()) ? Number(text.trim().replace(",", ".")) : null;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (typed === null || typed <= 0) return setError("errorPrice");
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await changePrice({ itemId: id, expected: current, price: typed }).catch(
        () => ({ ok: false, code: "generic" }) as const,
      );
      if (result.ok) {
        setCurrent(typed);
        setText("");
        setSaved(true);
      } else {
        setError(
          result.code === "invalid"
            ? "errorPrice"
            : result.code === "changed"
              ? "errorChanged"
              : result.code === "forbidden"
                ? "errorForbidden"
                : "errorGeneric",
        );
      }
    });
  }

  return (
    <li className="grid gap-2 p-3">
      <div className="grid gap-0.5">
        <Link href={`/stock/${id}`} prefetch={false} className="-my-2 w-fit py-2 font-semibold break-words text-primary underline-offset-4 hover:underline">
          {name}
        </Link>
        {cost > 0 ? <p className="num text-sm text-muted-foreground">{t("cost", { amount: formatBirr(cost, locale) })}</p> : null}
        {current > 0 ? (
          <>
            <p className="num text-sm">{t("now", { amount: formatBirr(current, locale) })}</p>
            <MarginLine price={current} cost={cost} />
          </>
        ) : (
          <p className="text-sm font-semibold text-urgent">{t("noPrice")}</p>
        )}
      </div>
      <form onSubmit={save} className="flex flex-wrap items-start gap-2">
        {suggested !== null && !saved ? (
          <Button type="button" variant="outline" className="num" onClick={() => setText(String(suggested))}>
            {t("use", { amount: formatBirr(suggested, locale) })}
          </Button>
        ) : null}
        <div className="min-w-32 flex-1">
          <BirrInput
            unitLabel={locale === "am" ? "ብር" : "ETB"}
            aria-label={t("newPrice", { name })}
            value={text}
            maxLength={11}
            aria-invalid={error === "errorPrice" || undefined}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
          />
        </div>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {t("save")}
        </Button>
      </form>
      <p aria-live="polite" className={error ? "text-sm font-semibold text-urgent" : saved ? "num text-sm font-semibold text-money-in" : "sr-only"}>
        {error ? t(error) : saved ? t("saved", { amount: formatBirr(current, locale) }) : ""}
      </p>
    </li>
  );
}
