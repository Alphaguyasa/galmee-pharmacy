"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Printer } from "lucide-react";
import { saveDoseLabel } from "@/actions/dose-labels";
import { DoseLabel } from "@/components/galmee/dose-label";
import { printReceipt } from "@/components/galmee/print-receipt-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { locales, type Locale } from "@/i18n/config";
import { recallCourse } from "@/lib/course-memory";
import { parseCounterNumber } from "@/lib/course-quantity";
import {
  applyRegimen,
  sameRegimen,
  type DoseForm,
  type DoseRegimen,
} from "@/lib/dose-label-form";
import {
  checkDoseLabel,
  DOSE_LIMITS,
  DOSE_UNITS,
  doseSentence,
  doseUnitWord,
  FOOD_RELATIONS,
  foodWords,
  type DoseField,
} from "@/lib/galmee/dose-label";
import { cn } from "@/lib/utils";
import { steadily } from "@/lib/galmee/steady";

const LANG_NAMES: Record<Locale, string> = {
  am: "አማርኛ",
  om: "Afaan Oromoo",
  en: "English",
};
const TIMES = Array.from({ length: DOSE_LIMITS.timesMax }, (_, i) => i + 1);
const chip =
  "flex min-h-11 items-center justify-center rounded-md border bg-background px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50";

export function DoseLabelForm({
  saleId,
  saleLineId,
  itemId,
  hasSaved,
  initial,
  presets,
  tenantName,
  drugNames,
  ethDates,
}: {
  saleId: string;
  saleLineId: string;
  itemId: string;
  /** A label saved earlier opens as saved; only a new one starts from the till's course. */
  hasSaved: boolean;
  initial: DoseForm;
  presets: (DoseRegimen & { id: string })[];
  tenantName: string;
  drugNames: Record<Locale, string>;
  ethDates: Record<Locale, string>;
}) {
  const t = useTranslations("doseLabel");
  const locale = useLocale() as Locale;
  const id = useId();
  const [form, setForm] = useState<DoseForm>(initial);
  const [qtyText, setQtyText] = useState(String(initial.qty));
  const [daysText, setDaysText] = useState(
    initial.days === null ? "" : String(initial.days),
  );
  const [error, setError] = useState<DoseField | "notFound" | "generic" | null>(
    null,
  );
  const [saved, setSaved] = useState(false);
  const [fromCourse, setFromCourse] = useState(false);

  // The course worked out at the till on this phone, if any (read after the first render: it lives in this browser).
  useEffect(() => {
    if (hasSaved) return;
    const c = recallCourse(saleId, itemId);
    if (!c) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read once after hydration
    setForm((f) => ({ ...f, qty: c.perDose, timesPerDay: c.timesPerDay, days: c.days }));
    setQtyText(String(c.perDose));
    setDaysText(String(c.days));
    setFromCourse(true);
  }, [hasSaved, saleId, itemId]);
  const [pending, startTransition] = useTransition();

  const set = (patch: Partial<DoseForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setSaved(false);
    setError(null);
  };
  const problem = checkDoseLabel({ ...form, note: form.note || null });
  const showError = error ?? null;
  const errId = `${id}-err`;
  const described = (field: DoseField) =>
    showError === field ? errId : undefined;

  function save() {
    const bad = checkDoseLabel({ ...form, note: form.note || null });
    if (bad) {
      setError(bad);
      return;
    }
    startTransition(steadily(async () => {
      const result = await saveDoseLabel({
        saleId,
        saleLineId,
        ...form,
        note: form.note || null,
      });
      if (!result.ok) {
        setError(result.code);
        return;
      }
      setSaved(true);
      printReceipt(document.getElementById(`${id}-label`));
    }));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
      <form
        className="grid gap-5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {fromCourse ? (
          <p role="status" className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
            {t("fromCourse")}
          </p>
        ) : null}
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-patient`}>{t("patient")}</Label>
          <Input
            id={`${id}-patient`}
            autoComplete="off"
            maxLength={DOSE_LIMITS.patientMax}
            value={form.patient}
            aria-invalid={showError === "patient" || undefined}
            aria-describedby={described("patient")}
            onChange={(e) => set({ patient: e.target.value })}
          />
        </div>

        {presets.length > 0 ? (
          <fieldset className="grid gap-1.5">
            <legend className="text-sm font-medium">{t("regimens")}</legend>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => {
                const chosen = sameRegimen(form, p);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={chosen}
                    className={cn(
                      "min-h-11 rounded-md border px-3 py-1.5 text-left text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                      chosen
                        ? "border-primary bg-primary font-semibold text-primary-foreground"
                        : "bg-background hover:bg-muted",
                    )}
                    onClick={() => {
                      set(applyRegimen(form, p));
                      setQtyText(String(p.qty));
                      setDaysText(p.days === null ? "" : String(p.days));
                    }}
                  >
                    {doseSentence(p, locale)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <div className="grid content-start gap-1.5">
            <Label htmlFor={`${id}-qty`}>{t("qty")}</Label>
            <Input
              id={`${id}-qty`}
              className="num"
              inputMode="decimal"
              autoComplete="off"
              value={qtyText}
              aria-invalid={showError === "qty" || undefined}
              aria-describedby={`${id}-qty-hint ${described("qty") ?? ""}`.trim()}
              onChange={(e) => {
                setQtyText(e.target.value);
                set({ qty: parseCounterNumber(e.target.value) });
              }}
            />
            <span
              id={`${id}-qty-hint`}
              className="text-xs text-muted-foreground"
            >
              {t("qtyHint")}
            </span>
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor={`${id}-unit`}>{t("unit")}</Label>
            <select
              id={`${id}-unit`}
              value={form.unit}
              onChange={(e) =>
                set({ unit: e.target.value as DoseForm["unit"] })
              }
              className="h-12 rounded-md border bg-background px-3 text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {DOSE_UNITS.map((u) => (
                <option key={u} value={u}>
                  {doseUnitWord(u, locale)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <fieldset className="grid gap-1.5">
          <legend className="text-sm font-medium">{t("times")}</legend>
          <div className="grid grid-cols-6 gap-1.5">
            {TIMES.map((n) => (
              <label key={n} className={cn(chip, "num px-0")}>
                <input
                  type="radio"
                  name={`${id}-times`}
                  value={n}
                  checked={form.timesPerDay === n}
                  onChange={() => set({ timesPerDay: n })}
                  className="sr-only"
                />
                {n}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="grid gap-1.5">
          <legend className="text-sm font-medium">{t("food")}</legend>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {FOOD_RELATIONS.map((f) => (
              <label key={f} className={chip}>
                <input
                  type="radio"
                  name={`${id}-food`}
                  value={f}
                  checked={form.food === f}
                  onChange={() => set({ food: f })}
                  className="sr-only"
                />
                {f === "any" ? t("foodAny") : foodWords(f, locale)}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-days`}>{t("days")}</Label>
          <Input
            id={`${id}-days`}
            className="num w-28"
            inputMode="numeric"
            autoComplete="off"
            value={daysText}
            aria-invalid={showError === "days" || undefined}
            aria-describedby={`${id}-days-hint ${described("days") ?? ""}`.trim()}
            onChange={(e) => {
              setDaysText(e.target.value);
              set({
                days:
                  e.target.value.trim() === ""
                    ? null
                    : parseCounterNumber(e.target.value),
              });
            }}
          />
          <span
            id={`${id}-days-hint`}
            className="text-xs text-muted-foreground"
          >
            {t("daysHint")}
          </span>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-note`}>{t("note")}</Label>
          <textarea
            id={`${id}-note`}
            rows={2}
            maxLength={DOSE_LIMITS.noteMax}
            value={form.note}
            aria-invalid={showError === "note" || undefined}
            aria-describedby={`${id}-note-hint ${described("note") ?? ""}`.trim()}
            onChange={(e) => set({ note: e.target.value })}
            className="rounded-md border bg-card px-3 py-2 text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          />
          <span
            id={`${id}-note-hint`}
            className="text-xs text-muted-foreground"
          >
            {t("noteHint")}
          </span>
        </div>

        <fieldset className="grid gap-1.5">
          <legend className="text-sm font-medium">{t("lang")}</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {locales.map((l) => (
              <label key={l} className={chip} lang={l}>
                <input
                  type="radio"
                  name={`${id}-lang`}
                  value={l}
                  checked={form.lang === l}
                  onChange={() => set({ lang: l })}
                  className="sr-only"
                />
                {LANG_NAMES[l]}
              </label>
            ))}
          </div>
        </fieldset>

        <div aria-live="polite" className="min-h-6">
          {showError ? (
            <p id={errId} role="alert" className="text-sm text-destructive">
              {t(`errors.${showError}`)}
            </p>
          ) : saved ? (
            <p className="text-sm font-semibold text-primary">{t("saved")}</p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          className="justify-self-start"
          disabled={pending}
        >
          <Printer aria-hidden />
          {pending ? t("saving") : t("save")}
        </Button>
      </form>

      <section
        aria-labelledby={`${id}-preview`}
        className="grid content-start gap-2"
      >
        <h2 id={`${id}-preview`} className="font-semibold">
          {t("preview")}
        </h2>
        {problem === null || problem === "patient" ? (
          <DoseLabel
            id={`${id}-label`}
            data={{
              ...form,
              days: form.days,
              tenantName,
              patient: form.patient,
              drug: drugNames[form.lang],
              note: form.note || null,
              ethDate: ethDates[form.lang],
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t(`errors.${problem}`)}
          </p>
        )}
      </section>
    </div>
  );
}
