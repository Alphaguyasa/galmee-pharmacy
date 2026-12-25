"use client";

import { useId, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus } from "lucide-react";
import { moveDosePresetAction, saveDosePresetAction, toggleDosePresetAction } from "@/actions/dose-labels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { parseCounterNumber } from "@/lib/course-quantity";
import type { DoseRegimen } from "@/lib/dose-label-form";
import { checkRegimen, duplicateOf, nextSort, orderPresets, type DosePreset } from "@/lib/dose-presets";
import { DOSE_LIMITS, DOSE_UNITS, doseSentence, doseUnitWord, FOOD_RELATIONS, foodWords } from "@/lib/galmee/dose-label";
import { cn } from "@/lib/utils";

const TIMES = Array.from({ length: DOSE_LIMITS.timesMax }, (_, i) => i + 1);
const chip =
  "flex min-h-11 items-center justify-center rounded-md border bg-background px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50";

type Editing = { id: string | null; sort: number; start: DoseRegimen };
const NEW_REGIMEN: DoseRegimen = { qty: 1, unit: "tablet", timesPerDay: 3, food: "after", days: 5 };

/** Owners and managers keep the one-tap regimens of the dose-label form: add, change, hide, show again. */
export function DosePresetsScreen({ presets }: { presets: DosePreset[] }) {
  const t = useTranslations("dosePresets");
  const locale = useLocale() as Locale;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { shown, hidden } = orderPresets(presets);

  function toggle(p: DosePreset) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await toggleDosePresetAction(p.id, !p.active);
        if (!r.ok) setError(t(`errors.${r.code}`));
      } catch {
        setError(t("errors.generic"));
      }
    });
  }

  function move(p: DosePreset, dir: "up" | "down") {
    setError(null);
    startTransition(async () => {
      try {
        const r = await moveDosePresetAction(p.id, dir);
        if (!r.ok) setError(t(`errors.${r.code}`));
      } catch {
        setError(t("errors.generic"));
      }
    });
  }

  const row = (p: DosePreset, i: number) => {
    const sentence = doseSentence(p, locale);
    return (
      <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3 first:border-t-0">
        <span className={cn("min-w-0 flex-1 break-words", !p.active && "text-muted-foreground")}>{sentence}</span>
        <span className="flex flex-wrap gap-2">
          {p.active ? (
            <>
              <Button type="button" variant="outline" size="icon" className="size-11" disabled={pending || i === 0}
                onClick={() => move(p, "up")} aria-label={t("upFor", { sentence })}>
                <ArrowUp className="size-4" aria-hidden />
              </Button>
              <Button type="button" variant="outline" size="icon" className="size-11" disabled={pending || i === shown.length - 1}
                onClick={() => move(p, "down")} aria-label={t("downFor", { sentence })}>
                <ArrowDown className="size-4" aria-hidden />
              </Button>
            </>
          ) : null}
          {p.active ? (
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={() => {
                setError(null);
                setEditing({ id: p.id, sort: p.sort, start: p });
              }}
              aria-label={t("editFor", { sentence })}
            >
              <Pencil className="size-4" aria-hidden />
              {t("edit")}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={pending}
            onClick={() => toggle(p)}
            aria-label={t(p.active ? "hideFor" : "showFor", { sentence })}
          >
            {p.active ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            {t(p.active ? "hide" : "show")}
          </Button>
        </span>
      </li>
    );
  };

  return (
    <div className="grid max-w-2xl gap-5">
      {editing ? (
        <PresetEditor
          key={editing.id ?? "new"}
          editing={editing}
          presets={presets}
          onDone={() => setEditing(null)}
        />
      ) : (
        <Button
          type="button"
          size="lg"
          className="h-12 w-fit"
          onClick={() => {
            setError(null);
            setEditing({ id: null, sort: nextSort(presets), start: NEW_REGIMEN });
          }}
        >
          <Plus className="size-5" aria-hidden />
          {t("add")}
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}

      <section aria-labelledby="presets-shown" className="grid gap-1 rounded-lg border bg-card px-4 py-2">
        <h2 id="presets-shown" className="pt-2 font-semibold">
          {t("shownTitle")}
        </h2>
        {shown.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul>{shown.map(row)}</ul>
        )}
      </section>

      {hidden.length > 0 ? (
        <section aria-labelledby="presets-hidden" className="grid gap-1 rounded-lg border px-4 py-2">
          <h2 id="presets-hidden" className="pt-2 font-semibold">
            {t("hiddenTitle")}
          </h2>
          <ul>{hidden.map(row)}</ul>
        </section>
      ) : null}
    </div>
  );
}

function PresetEditor({ editing, presets, onDone }: { editing: Editing; presets: DosePreset[]; onDone: () => void }) {
  const t = useTranslations("dosePresets");
  const tl = useTranslations("doseLabel");
  const locale = useLocale() as Locale;
  const id = useId();
  const [r, setR] = useState<DoseRegimen>(editing.start);
  const [qtyText, setQtyText] = useState(String(editing.start.qty));
  const [daysText, setDaysText] = useState(editing.start.days === null ? "" : String(editing.start.days));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<DoseRegimen>) => {
    setR((x) => ({ ...x, ...patch }));
    setError(null);
  };
  const bad = checkRegimen(r);

  function save() {
    if (bad) {
      setError(tl(`errors.${bad}`));
      return;
    }
    if (duplicateOf(presets, r, editing.id ?? undefined)) {
      setError(t("duplicate"));
      return;
    }
    startTransition(async () => {
      try {
        const res = await saveDosePresetAction({ id: editing.id, sort: editing.sort, ...r });
        if (res.ok) onDone();
        else setError(t(`errors.${res.code}`));
      } catch {
        setError(t("errors.generic"));
      }
    });
  }

  return (
    <form
      noValidate
      aria-labelledby={`${id}-title`}
      className="grid gap-5 rounded-lg border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <h2 id={`${id}-title`} className="font-semibold">
        {t(editing.id ? "editTitle" : "newTitle")}
      </h2>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid content-start gap-1.5">
          <Label htmlFor={`${id}-qty`}>{tl("qty")}</Label>
          <Input
            id={`${id}-qty`}
            className="num"
            inputMode="decimal"
            autoComplete="off"
            value={qtyText}
            aria-invalid={bad === "qty" || undefined}
            aria-describedby={`${id}-qty-hint`}
            onChange={(e) => {
              setQtyText(e.target.value);
              set({ qty: parseCounterNumber(e.target.value) });
            }}
          />
          <span id={`${id}-qty-hint`} className="text-xs text-muted-foreground">
            {tl("qtyHint")}
          </span>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor={`${id}-unit`}>{tl("unit")}</Label>
          <select
            id={`${id}-unit`}
            value={r.unit}
            onChange={(e) => set({ unit: e.target.value as DoseRegimen["unit"] })}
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
        <legend className="text-sm font-medium">{tl("times")}</legend>
        <div className="grid grid-cols-6 gap-1.5">
          {TIMES.map((n) => (
            <label key={n} className={cn(chip, "num px-0")}>
              <input
                type="radio"
                name={`${id}-times`}
                value={n}
                checked={r.timesPerDay === n}
                onChange={() => set({ timesPerDay: n })}
                className="sr-only"
              />
              {n}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-1.5">
        <legend className="text-sm font-medium">{tl("food")}</legend>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {FOOD_RELATIONS.map((f) => (
            <label key={f} className={chip}>
              <input
                type="radio"
                name={`${id}-food`}
                value={f}
                checked={r.food === f}
                onChange={() => set({ food: f })}
                className="sr-only"
              />
              {f === "any" ? tl("foodAny") : foodWords(f, locale)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-days`}>{tl("days")}</Label>
        <Input
          id={`${id}-days`}
          className="num w-28"
          inputMode="numeric"
          autoComplete="off"
          value={daysText}
          aria-invalid={bad === "days" || undefined}
          aria-describedby={`${id}-days-hint`}
          onChange={(e) => {
            setDaysText(e.target.value);
            set({ days: e.target.value.trim() === "" ? null : parseCounterNumber(e.target.value) });
          }}
        />
        <span id={`${id}-days-hint`} className="text-xs text-muted-foreground">
          {tl("daysHint")}
        </span>
      </div>

      <p className="rounded-md bg-muted px-3 py-2 text-sm">
        <span className="text-muted-foreground">{t("preview")} </span>
        <span className="font-semibold">{bad ? "…" : doseSentence(r, locale)}</span>
      </p>

      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" className="h-12" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </Button>
        <Button type="button" variant="outline" size="lg" className="h-12" disabled={pending} onClick={onDone}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
