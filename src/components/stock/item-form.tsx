"use client";

import { typedNumber } from "@/lib/galmee/typed-number";
import { startTransition, useActionState, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { addItem, editItem, type ItemFormState } from "@/actions/stock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BarcodeScanner } from "@/components/sell/barcode-scanner";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/format";
import { ITEM_UNITS } from "@/lib/item-units";
import { margin } from "@/lib/medicine";
import { steady } from "@/lib/galmee/steady";

export type ItemFormValues = {
  id: string;
  nameEn: string;
  nameAm: string;
  nameOm: string;
  sku: string;
  unit: string;
  price: number;
  cost: number;
  reorderLevel: number;
  tracksExpiry: boolean;
  /** The unit cannot change while there is stock counted in it. */
  unitLocked: boolean;
};
const INITIAL: ItemFormState = {};

function Field({ id, label, ...props }: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} autoComplete="off" {...props} />
    </div>
  );
}

const amount = (text: string) => typedNumber(text) ?? Number.NaN;

/** What one unit earns at the typed prices, so a price under the cost is seen before it is saved. */
export function MarginLine({ price, cost }: { price: number; cost: number }) {
  const t = useTranslations("medicine");
  const locale = useLocale() as Locale;
  const m = margin(price, cost);
  if (!m) return null;
  const text =
    m.state === "loss"
      ? t("loses", { amount: formatBirr(-m.earned, locale) })
      : t("earns", { amount: formatBirr(m.earned, locale), percent: m.percent ?? 0 });
  return (
    <p
      className={
        m.state === "loss"
          ? "num text-sm font-semibold text-urgent"
          : m.state === "thin"
            ? "num text-sm font-semibold text-warn"
            : "num text-sm text-muted-foreground"
      }
    >
      {text}
    </p>
  );
}

/** Adds a medicine, or changes the one in `item`. */
export function ItemForm({ item }: { item?: ItemFormValues }) {
  const t = useTranslations("newItem");
  const tStock = useTranslations("stock");
  const [state, action, pending] = useActionState(steady(item ? editItem : addItem), INITIAL);
  const [price, setPrice] = useState(item ? String(item.price) : "");
  const [cost, setCost] = useState(item ? String(item.cost) : "");
  const units: readonly string[] =
    item && !(ITEM_UNITS as readonly string[]).includes(item.unit) ? [item.unit, ...ITEM_UNITS] : ITEM_UNITS;
  const skuRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        // Not `action={...}`: React would empty the form after a refused save (a code already in use).
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {item ? <input type="hidden" name="id" value={item.id} /> : null}
      <Field id="nameEn" label={t("nameEn")} defaultValue={item?.nameEn} required maxLength={120} spellCheck={false} />
      <Field id="nameAm" label={t("nameAm")} defaultValue={item?.nameAm} maxLength={120} lang="am" />
      <Field id="nameOm" label={t("nameOm")} defaultValue={item?.nameOm} maxLength={120} lang="om" spellCheck={false} />
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="unit">{t("unit")}</Label>
          <select
            id="unit"
            name="unit"
            defaultValue={item?.unit ?? "strip"}
            disabled={item?.unitLocked}
            aria-describedby={item?.unitLocked ? "unit-locked" : undefined}
            className="flex h-12 w-full rounded-md border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:bg-muted disabled:text-muted-foreground"
          >
            {units.map((unit) => (
              <option key={unit} value={unit}>
                {tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit}
              </option>
            ))}
          </select>
          {item?.unitLocked ? <input type="hidden" name="unit" value={item.unit} /> : null}
        </div>
        <Field
          id="sku"
          ref={skuRef}
          label={t("sku")}
          defaultValue={item?.sku}
          maxLength={40}
          spellCheck={false}
          autoCapitalize="characters"
          enterKeyHint="next"
          onKeyDown={(e) => {
            // A typing barcode scanner ends with Enter: go on to the price instead of sending a half-filled form.
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            priceRef.current?.focus();
          }}
        />
      </div>
      {item?.unitLocked ? (
        <p id="unit-locked" className="-mt-2 text-sm text-muted-foreground">
          {t("unitLocked")}
        </p>
      ) : null}
      <BarcodeScanner
        onCode={(code) => {
          if (skuRef.current) skuRef.current.value = code.trim().slice(0, 40);
          priceRef.current?.focus();
        }}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field id="price" ref={priceRef} label={t("price")} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" required className="num" />
        <Field id="cost" label={t("cost")} value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" required className="num" />
      </div>
      <MarginLine price={amount(price)} cost={amount(cost)} />
      <Field id="reorderLevel" label={t("reorderLevel")} inputMode="decimal" defaultValue={String(item?.reorderLevel ?? 0)} className="num" />
      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" name="tracksExpiry" defaultChecked={item?.tracksExpiry ?? true} className="size-5 accent-primary" />
        <span>{t("tracksExpiry")}</span>
      </label>
      <p aria-live="polite" className={state.error ? "text-sm font-semibold text-expiry-red" : "sr-only"}>
        {state.error ? t(state.error) : ""}
      </p>
      <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
        {item ? t("submitEdit") : t("submit")}
      </Button>
    </form>
  );
}
