"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { addCustomer, editCustomer, type CustomerFormState } from "@/actions/customers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { steadily } from "@/lib/galmee/steady";

export type CustomerFormValues = { id: string; name: string; phone: string | null; creditLimit: number | null; notes: string | null };

/** Add a customer, or with `customer` correct one. A refused save keeps what was typed. */
export function CustomerForm({ customer }: { customer?: CustomerFormValues }) {
  const t = useTranslations("customers");
  const [state, setState] = useState<CustomerFormState>({});
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(steadily(async () => setState((customer ? await editCustomer(customer.id, {}, data) : await addCustomer({}, data)) ?? {})));
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="name">{t("name")}</Label>
        <Input id="name" name="name" required maxLength={120} autoComplete="off" defaultValue={customer?.name} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="phone">{t("phone")}</Label>
        <Input id="phone" name="phone" type="tel" inputMode="tel" maxLength={20} autoComplete="off" className="num" defaultValue={customer?.phone ?? ""} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="creditLimit">{t("creditLimit")}</Label>
        <Input
          id="creditLimit"
          name="creditLimit"
          inputMode="decimal"
          autoComplete="off"
          className="num"
          defaultValue={customer?.creditLimit ?? ""}
          aria-describedby="creditLimit-hint"
        />
        <p id="creditLimit-hint" className="text-sm text-muted-foreground">
          {t("creditLimitHint")}
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="notes">{t("notes")}</Label>
        <textarea
          id="notes"
          name="notes"
          maxLength={500}
          rows={3}
          defaultValue={customer?.notes ?? ""}
          className="w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-describedby="notes-hint"
        />
        <p id="notes-hint" className="text-sm text-muted-foreground">
          {t("notesHint")}
        </p>
      </div>
      <p aria-live="polite" className={state.error ? "text-sm font-semibold text-expiry-red" : "sr-only"}>
        {state.error ? t(state.error, { name: state.other?.name ?? "" }) : ""}{" "}
        {state.other ? (
          <Link href={`/customers/${state.other.id}`} className="inline-flex min-h-10 items-center underline underline-offset-4">
            {t("openOther")}
          </Link>
        ) : null}
      </p>
      <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
        {t("save")}
      </Button>
    </form>
  );
}
