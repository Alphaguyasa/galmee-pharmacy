"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatQty } from "@/lib/format";
import { courseKind, courseQuantity, parseCounterNumber, type CourseField } from "@/lib/course-quantity";
import { DOSE_LIMITS } from "@/lib/galmee/dose-label";
import type { Course } from "@/lib/course-memory";

const TIMES = Array.from({ length: DOSE_LIMITS.timesMax }, (_, i) => i + 1);

/**
 * "1 tablet, 3 times a day, 7 days" -> the quantity to sell, under a cart line.
 * Only shown for items counted by dose (tablets, sachets, strips, packs).
 */
export function CourseCalculator({
  unit,
  unitLabel,
  tabletLabel,
  qtyOnHand,
  disabled,
  onUse,
}: {
  unit: string;
  /** The item's unit, already translated. */
  unitLabel: string;
  /** The word for tablets, already translated (what a strip or pack holds). */
  tabletLabel: string;
  qtyOnHand: number;
  disabled: boolean;
  /** The quantity to sell, and the course it came from (remembered for the dose sticker). */
  onUse: (qty: number, course: Course) => void;
}) {
  const t = useTranslations("sell.course");
  const id = useId();
  const kind = courseKind(unit);
  const [open, setOpen] = useState(false);
  const [perDose, setPerDose] = useState("1");
  const [times, setTimes] = useState(3);
  const [days, setDays] = useState("5");
  const [packSize, setPackSize] = useState("10");
  const [touched, setTouched] = useState(false);
  // Said once after "Use", since the panel closes and the quantity changes above.
  const [usedQty, setUsedQty] = useState<number | null>(null);

  if (kind === null) return null;

  const input = {
    perDose: parseCounterNumber(perDose),
    timesPerDay: times,
    days: parseCounterNumber(days),
    packSize: kind === "pack" ? parseCounterNumber(packSize) : 1,
  };
  const result = courseQuantity(input);
  const errorFor = (field: CourseField) => (touched && !result.ok && result.field === field ? `${id}-err` : undefined);

  return (
    <div className="grid gap-2">
      <Button
        type="button"
        variant="ghost"
        className="justify-self-start"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        disabled={disabled}
        onClick={() => { setOpen((o) => !o); setUsedQty(null); }}
      >
        <Calculator className="size-4" aria-hidden />
        {open ? t("close") : t("open")}
      </Button>

      <span role="status" className="text-sm text-muted-foreground empty:hidden">{!open && usedQty !== null ? t("used", { qty: usedQty }) : ""}</span>

      {open ? (
        <div id={`${id}-panel`} className="grid gap-3 rounded-md bg-muted/50 p-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-dose`}>{t("perDose", { unit: kind === "pack" ? tabletLabel : unitLabel })}</Label>
              <Input
                id={`${id}-dose`}
                className="num"
                inputMode="decimal"
                autoComplete="off"
                value={perDose}
                aria-invalid={errorFor("perDose") ? true : undefined}
                aria-describedby={`${id}-dose-hint ${errorFor("perDose") ?? ""}`.trim()}
                onChange={(e) => { setPerDose(e.target.value); setTouched(true); }}
              />
              <span id={`${id}-dose-hint`} className="text-xs text-muted-foreground">{t("perDoseHint")}</span>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor={`${id}-days`}>{t("days")}</Label>
              <Input
                id={`${id}-days`}
                className="num"
                inputMode="numeric"
                autoComplete="off"
                value={days}
                aria-invalid={errorFor("days") ? true : undefined}
                aria-describedby={errorFor("days")}
                onChange={(e) => { setDays(e.target.value); setTouched(true); }}
              />
            </div>
          </div>

          <fieldset className="grid gap-1.5">
            <legend className="text-sm font-medium">{t("times")}</legend>
            <div className="grid grid-cols-6 gap-1.5">
              {TIMES.map((n) => (
                <label
                  key={n}
                  className="num flex h-11 items-center justify-center rounded-md border bg-background text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
                >
                  <input type="radio" name={`${id}-times`} value={n} checked={times === n} onChange={() => { setTimes(n); setTouched(true); }} className="sr-only" />
                  {n}
                </label>
              ))}
            </div>
          </fieldset>

          {kind === "pack" ? (
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-pack`}>{t(unit === "pack" ? "packSize_pack" : "packSize_strip")}</Label>
              <Input
                id={`${id}-pack`}
                className="num w-28"
                inputMode="numeric"
                autoComplete="off"
                value={packSize}
                aria-invalid={errorFor("packSize") ? true : undefined}
                aria-describedby={errorFor("packSize")}
                onChange={(e) => { setPackSize(e.target.value); setTouched(true); }}
              />
            </div>
          ) : null}

          <div aria-live="polite" className="grid gap-1">
            {result.ok ? (
              <>
                <p className="num text-sm text-muted-foreground">
                  {t("formula", { perDose: formatQty(input.perDose), times, days: input.days, doses: result.doses })}
                </p>
                <p className="font-semibold">
                  {kind === "pack"
                    ? t("sellPacks", { qty: result.sellQty, unit: unitLabel, spare: result.spare })
                    : t("sellSingle", { qty: result.sellQty, unit: unitLabel })}
                </p>
                {result.sellQty > qtyOnHand ? <p className="text-sm text-destructive">{t("short", { qty: formatQty(qtyOnHand) })}</p> : null}
              </>
            ) : touched ? (
              <p id={`${id}-err`} className="text-sm text-destructive">
                {t(`error${result.field}`)}
              </p>
            ) : null}
          </div>

          <Button
            type="button"
            className="justify-self-start"
            disabled={disabled || !result.ok}
            onClick={() => {
              if (!result.ok) return;
              const qty = Math.min(result.sellQty, qtyOnHand);
              onUse(qty, { perDose: input.perDose, timesPerDay: times, days: input.days });
              setUsedQty(qty);
              setOpen(false);
            }}
          >
            {t("use")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
