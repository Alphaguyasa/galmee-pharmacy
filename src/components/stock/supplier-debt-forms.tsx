"use client";

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { saveSupplierEntry, strikeOutEntry, type SupplierDebtState } from "@/actions/supplier-debts";
import { ClientRefInput } from "@/components/galmee/client-ref-input";
import { EthDayField } from "@/components/galmee/eth-day-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shiftIsoDay } from "@/lib/ethiopian-date";
import { steady } from "@/lib/galmee/steady";
import { useBilling } from "@/lib/galmee/use-billing";

const METHODS = ["cash", "telebirr", "cbe_birr", "bank"] as const;

/** What was typed stays when the server refuses it (an `action=` form is emptied). */
function Frame({ action, submit, children }: { action: (prev: SupplierDebtState, data: FormData) => Promise<SupplierDebtState>; submit: string; children: ReactNode }) {
  const t = useTranslations("supplierDebts");
  const { locked } = useBilling();
  const [state, formAction, pending] = useActionState(steady(action), undefined);
  const error = locked ? "errorLocked" : state?.error;
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => formAction(data));
  }
  return (
    <form onSubmit={send} className="grid gap-4">
      {children}
      {error ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {t(error)}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending || locked} aria-busy={pending} className="h-auto min-h-12 whitespace-normal">
        {submit}
      </Button>
    </form>
  );
}

/** A bill (goods taken on credit) or a payment to the supplier. */
export function SupplierEntryForm({ supplierId, kind, owed, today, amount: start = "" }: { supplierId: string; kind: "bill" | "payment"; owed: number; today: string; amount?: string }) {
  const t = useTranslations("supplierDebts");
  const tMethods = useTranslations("customers.methods");
  const locale = useLocale();
  const [clientRef] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState(start);
  const [withDue, setWithDue] = useState(false);

  return (
    <Frame action={saveSupplierEntry} submit={t(kind === "bill" ? "saveBill" : "savePayment")}>
      <input type="hidden" name="supplier" value={supplierId} />
      <input type="hidden" name="kind" value={kind} />
      <ClientRefInput value={clientRef} />
      <div className="grid gap-2">
        <Label htmlFor="amount">{t(kind === "bill" ? "billAmount" : "paymentAmount")}</Label>
        <Input id="amount" name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} required inputMode="decimal" autoComplete="off" className="num" />
        {kind === "payment" && owed > 0 ? (
          <Button type="button" variant="outline" className="h-auto min-h-12 justify-self-start whitespace-normal" onClick={() => setAmount(String(owed))}>
            {t("payAll")}
          </Button>
        ) : null}
      </div>
      {kind === "payment" ? (
        <div className="grid gap-2">
          <Label htmlFor="method">{t("method")}</Label>
          <select id="method" name="method" defaultValue="cash" className="h-12 rounded-md border border-input bg-card px-3 text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {tMethods(m)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <EthDayField name="day" label={t(kind === "bill" ? "billDay" : "paymentDay")} lang={locale} defaultValue={today} min={shiftIsoDay(today, -366)} max={today} />
      {kind === "bill" ? (
        withDue ? (
          <div className="grid gap-1">
            <EthDayField name="due" label={t("due")} lang={locale} defaultValue={shiftIsoDay(today, 30)} max={shiftIsoDay(today, 366)} today={shiftIsoDay(today, 366)} />
            <Button type="button" variant="ghost" className="min-h-12 justify-self-start px-0 underline underline-offset-4" onClick={() => setWithDue(false)}>
              {t("dueRemove")}
            </Button>
          </div>
        ) : (
          <div className="grid gap-2">
            <p className="text-sm font-medium">{t("due")}</p>
            <Button type="button" variant="outline" className="min-h-12 justify-self-start" onClick={() => setWithDue(true)}>
              {t("dueAdd")}
            </Button>
          </div>
        )
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="note">{t("entryNote")}</Label>
        <Input id="note" name="note" maxLength={200} autoComplete="off" />
      </div>
    </Frame>
  );
}

export function StrikeOutForm({ supplierId, entryId }: { supplierId: string; entryId: string }) {
  const t = useTranslations("supplierDebts");
  return (
    <Frame action={strikeOutEntry} submit={t("strikeOut")}>
      <input type="hidden" name="supplier" value={supplierId} />
      <input type="hidden" name="entry" value={entryId} />
      <div className="grid gap-2">
        <Label htmlFor="reason">{t("reason")}</Label>
        <Input id="reason" name="reason" required minLength={3} maxLength={200} autoComplete="off" />
      </div>
    </Frame>
  );
}
