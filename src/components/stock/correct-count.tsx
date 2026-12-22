"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { correctBatch } from "@/actions/stock";
import { Sheet } from "@/components/galmee/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatQty } from "@/lib/format";
import { ADJUST_REASONS, adjustProblem, parseQty, type AdjustReason } from "@/lib/medicine";

type ErrorKey = "errorQty" | "errorSame" | "errorOnlyLess" | "errorChanged" | "errorForbidden" | "errorGeneric";

/** Sets one batch to what is really on the shelf, with the reason. */
export function CorrectCount({
  itemId,
  batchId,
  qty,
  unit,
  label,
}: {
  itemId: string;
  batchId: string;
  qty: number;
  unit: string;
  /** Which batch, for the button's spoken name. */
  label: string;
}) {
  const t = useTranslations("medicine");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [reason, setReason] = useState<AdjustReason>("count");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const typed = parseQty(text);
  const diff = typed === null ? 0 : Math.round((typed - qty) * 1000) / 1000;
  const id = `count-${batchId}`;

  function start() {
    setText("");
    setReason("count");
    setError(null);
    setSaved(false);
    setOpen(true);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (typed === null) return setError("errorQty");
    const problem = adjustProblem({ from: qty, to: typed, reason });
    if (problem) return setError(problem === "same" ? "errorSame" : "errorOnlyLess");
    setError(null);
    startTransition(async () => {
      const result = await correctBatch({ itemId, batchId, expectedQty: qty, newQty: typed, reason }).catch(
        () => ({ ok: false, code: "generic" }) as const,
      );
      if (result.ok) {
        setOpen(false);
        setSaved(true);
      } else {
        setError(
          result.code === "changed"
            ? "errorChanged"
            : result.code === "forbidden"
              ? "errorForbidden"
              : result.code === "invalid"
                ? "errorQty"
                : "errorGeneric",
        );
      }
    });
  }

  return (
    <div className="grid justify-items-start gap-1">
      <Button type="button" variant="outline" onClick={start} aria-label={`${t("correct")}: ${label}`}>
        {t("correct")}
      </Button>
      <p role="status" className={saved ? "text-sm font-semibold text-money-in" : "sr-only"}>
        {saved ? t("saved") : ""}
      </p>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("correctTitle")} closeLabel={t("close")}>
        <form onSubmit={save} className="grid gap-4">
          <div className="grid gap-0.5">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="num font-semibold">{t("correctNow", { qty: formatQty(qty), unit })}</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-qty`}>{t("correctQty")}</Label>
            <Input
              id={`${id}-qty`}
              className="num"
              inputMode="decimal"
              autoComplete="off"
              maxLength={11}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              aria-describedby={`${id}-diff`}
              aria-invalid={error === "errorQty" || error === "errorSame" || error === "errorOnlyLess" || undefined}
            />
            <p id={`${id}-diff`} className="num min-h-5 text-sm text-muted-foreground">
              {diff > 0 ? t("more", { qty: formatQty(diff) }) : diff < 0 ? t("less", { qty: formatQty(-diff) }) : ""}
            </p>
          </div>
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-sm font-semibold">{t("reason")}</legend>
            {ADJUST_REASONS.map((r) => (
              <label key={r} className="flex min-h-12 items-center gap-3">
                <input
                  type="radio"
                  name={`${id}-reason`}
                  value={r}
                  checked={reason === r}
                  onChange={() => {
                    setReason(r);
                    setError(null);
                  }}
                  className="size-5 shrink-0 accent-primary"
                />
                <span>{t(`reasons.${r}`)}</span>
              </label>
            ))}
          </fieldset>
          <p aria-live="polite" className={error ? "text-sm font-semibold text-urgent" : "sr-only"}>
            {error ? t(error) : ""}
          </p>
          <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
            {t("save")}
          </Button>
        </form>
      </Sheet>
    </div>
  );
}
