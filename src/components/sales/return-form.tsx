"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { takeSaleBack } from "@/actions/returns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatBirr, formatQty } from "@/lib/format";
import { useBilling } from "@/lib/galmee/use-billing";
import { parseQty } from "@/lib/medicine";
import { openQty, RETURN_METHODS, RETURN_REASONS, splitReturn, type ReturnableLine, type ReturnErrorCode, type ReturnMethod } from "@/lib/sale-return";

type Line = ReturnableLine & { name: string; unit: string };
const choice = "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border bg-card px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-accent";

export function ReturnForm({
  saleId,
  lines,
  credit,
  paidWith,
}: {
  saleId: string;
  lines: Line[];
  /** Set when part of the sale was on credit: what the return may take off this customer's debt. */
  credit: { name: string; onCredit: number; alreadyOffDebt: number; balance: number } | null;
  paidWith: string;
}) {
  const t = useTranslations("saleReturn");
  const tMethods = useTranslations("reports.methods");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const readOnly = useBilling().locked;
  const [qty, setQty] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<(typeof RETURN_REASONS)[number] | "">("");
  const [other, setOther] = useState("");
  const [restock, setRestock] = useState<boolean | null>(null);
  const [method, setMethod] = useState<ReturnMethod>(RETURN_METHODS.find((m) => m === paidWith) ?? "cash");
  // One ref for this form: pressing twice, or again after a lost answer, never gives the money back twice.
  const [clientRef] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<ReturnErrorCode | "nothing" | "tooMany" | "restock" | null>(null);
  const [pending, startTransition] = useTransition();

  const open = lines.filter((l) => openQty(l) > 0);
  const picks = open.map((l) => ({ line: l, qty: parseQty(qty[l.lineId] ?? "") ?? 0 }));
  // Something stands there that is no number: left out, the customer would get too little back.
  const unread = (l: Line) => (qty[l.lineId] ?? "").trim() !== "" && parseQty(qty[l.lineId] ?? "") === null;
  const tooMany = picks.some((p) => p.qty > openQty(p.line));
  const chosen = picks.filter((p) => p.qty > 0);
  const split = splitReturn({ picks: chosen.map((p) => ({ qty: p.qty, price: p.line.price })), onCredit: credit?.onCredit ?? 0, alreadyOffDebt: credit?.alreadyOffDebt ?? 0, balance: credit?.balance ?? 0 });

  function submit() {
    const text = reason === "other" ? other.trim() : reason ? t(`reasons.${reason}`) : "";
    if (tooMany) return setError("tooMany");
    if (chosen.length === 0 || open.some(unread)) return setError("nothing");
    if (text.length < 3) return setError("reasonRequired");
    if (restock === null) return setError("restock");
    setError(null);
    startTransition(async () => {
      try {
        const r = await takeSaleBack({
          saleId, lines: chosen.map((p) => ({ lineId: p.line.lineId, qty: p.qty })), reason: text, restock, clientRef, ...(split.moneyBack > 0 ? { method } : {}),
        });
        if (r.ok) router.push(`/sales/${saleId}`);
        else setError(r.code);
      } catch {
        setError("generic");
      }
    });
  }

  if (open.length === 0) return <p className="rounded-md border bg-card p-4">{t("allBack")}</p>;
  return (
    <form
      className="grid gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <fieldset className="grid gap-3">
        <legend className="flex w-full items-center justify-between gap-3 font-semibold">{t("what")}</legend>
        <Button type="button" variant="outline" className="justify-self-start" onClick={() => setQty(Object.fromEntries(open.map((l) => [l.lineId, String(openQty(l))])))}>
          {t("everything")}
        </Button>
        <ul className="grid">
          {open.map((l) => {
            const bad = unread(l) || (parseQty(qty[l.lineId] ?? "") ?? 0) > openQty(l);
            return (
              <li key={l.lineId} className="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-3 border-b py-3">
                <Label htmlFor={`q-${l.lineId}`} className="grid gap-0.5">
                  <span className="font-semibold break-words">{l.name}</span>
                  <span className="num text-sm font-normal text-muted-foreground">
                    {t("sold", { qty: formatQty(l.qty), price: formatBirr(l.price, locale) })}
                    {l.returned > 0 ? ` · ${t("alreadyBack", { qty: formatQty(l.returned) })}` : ""}
                  </span>
                </Label>
                <Input
                  id={`q-${l.lineId}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  className="num h-12 text-right"
                  aria-invalid={bad}
                  value={qty[l.lineId] ?? ""}
                  onChange={(e) => setQty({ ...qty, [l.lineId]: e.target.value })}
                />
              </li>
            );
          })}
        </ul>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">{t("why")}</legend>
        {RETURN_REASONS.map((r) => (
          <label key={r} className={choice}>
            <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="size-5 shrink-0 accent-primary" />
            {t(`reasons.${r}`)}
          </label>
        ))}
        {reason === "other" ? <Input aria-label={t("otherLabel")} placeholder={t("otherLabel")} maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} className="h-12" /> : null}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">{t("shelf")}</legend>
        {[true, false].map((v) => (
          <label key={String(v)} className={choice}>
            <input type="radio" name="restock" checked={restock === v} onChange={() => setRestock(v)} className="size-5 shrink-0 accent-primary" />
            <span className="grid">
              {t(v ? "restock" : "noRestock")}
              <span className="text-sm text-muted-foreground">{t(v ? "restockHint" : "noRestockHint")}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {split.moneyBack > 0 ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">{t("howBack")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {RETURN_METHODS.map((m) => (
              <label key={m} className={choice}>
                <input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} className="size-5 shrink-0 accent-primary" />
                {tMethods(m)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="grid gap-2 rounded-md border bg-card p-4" aria-live="polite">
        {split.offDebt > 0 && credit ? (
          <p className="num flex justify-between gap-3">
            <span>{t("offDebt", { name: credit.name })}</span>
            <span className="font-semibold whitespace-nowrap">{formatBirr(split.offDebt, locale)}</span>
          </p>
        ) : null}
        <p className="num flex items-baseline justify-between gap-3">
          <span className="font-semibold">{t("moneyBack")}</span>
          <span className="text-2xl font-bold whitespace-nowrap">{formatBirr(split.moneyBack, locale)}</span>
        </p>
      </div>

      {error ? <p role="alert" className="rounded-md bg-urgent/10 p-3 font-semibold text-urgent">{t(`errors.${error}`)}</p> : null}
      <Button type="submit" size="lg" disabled={pending || readOnly} aria-busy={pending} className="h-auto min-h-12 whitespace-normal">
        {pending ? t("saving") : t("save")}
      </Button>
    </form>
  );
}
