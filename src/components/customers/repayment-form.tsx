"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { repay } from "@/actions/customers";
import { BirrInput } from "@/components/galmee/birr-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/format";
import { useBilling } from "@/lib/galmee/use-billing";
import { useSyncState } from "@/lib/galmee/use-sync-state";
import { getOffline } from "@/lib/offline";
import { parseAmount, sendRepaymentOrQueue, waitingRepaid, type RepaymentOutcome } from "@/lib/offline-repayment";

const METHODS = ["cash", "telebirr", "cbe_birr", "bank"] as const;
type Method = (typeof METHODS)[number];

const ERROR = { overBalance: "errorOverBalance", notFound: "errorNotFound", locked: "errorLocked", generic: "errorRepay" } as const;

export function RepaymentForm({ customerId, balance }: { customerId: string; balance: number }) {
  const t = useTranslations("customers");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const readOnly = useBilling().locked;
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [reference, setReference] = useState("");
  // Same id on a retry, so a lost reply can never record the payment twice.
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [{ queue, engine }] = useState(getOffline);
  const syncState = useSyncState(engine);
  // Paid without a network and still on this phone: the page (often its kept copy) does not know it yet.
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    let live = true;
    queue
      .list("pending")
      .then((entries) => live && setWaiting(waitingRepaid(entries, customerId)))
      .catch(() => undefined); // no storage in this browser: nothing can be waiting
    return () => {
      live = false;
    };
  }, [queue, customerId, syncState]);
  const owed = Math.round((balance - waiting) * 100) / 100;

  function submit() {
    setMessage(null);
    const value = parseAmount(amount);
    if (value === null) {
      setMessage({ tone: "error", text: t("errorAmount") });
      return;
    }
    if (waiting > 0 && value > owed) {
      setMessage({ tone: "error", text: t("errorOverBalance") });
      return;
    }
    startTransition(async () => {
      const input = { customerId, amount: value, method, reference: reference || undefined, clientRef };
      let result: RepaymentOutcome;
      // No network, or older entries still waiting: this one waits behind them, in order.
      if (!navigator.onLine || engine.getState().pending > 0) result = await sendRepaymentOrQueue(engine, input);
      else {
        try {
          result = await repay(input);
        } catch {
          // No answer: the same reference goes into the queue, so it cannot be counted twice.
          result = await sendRepaymentOrQueue(engine, input);
        }
      }
      if (result === "queued" || result.ok) {
        setAmount("");
        setReference("");
        setClientRef(crypto.randomUUID());
        setMessage({ tone: "ok", text: t(result === "queued" ? "repaidOnPhone" : "repaid") });
        if (result !== "queued") router.refresh();
      } else {
        setMessage({ tone: "error", text: t(ERROR[result.code]) });
      }
    });
  }

  return (
    <section className="grid gap-3 rounded-md border p-3">
      <h2 className="font-semibold">{t("recordPayment")}</h2>
      {waiting > 0 ? (
        <p role="status" className="num rounded-md bg-band p-3 text-sm font-semibold">
          {t("paymentWaiting", { amount: formatBirr(waiting, locale), left: formatBirr(Math.max(0, owed), locale) })}
        </p>
      ) : null}
      {readOnly ? <p className="text-sm font-semibold text-urgent">{t("errorLocked")}</p> : null}
      <div className="grid gap-1.5">
        <Label htmlFor="amount">{t("amount")}</Label>
        <BirrInput
          id="amount"
          unitLabel={locale === "am" ? "ብር" : "ETB"}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="text-sm font-medium">{t("method")}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {METHODS.map((m) => (
            <label
              key={m}
              className="flex h-12 items-center justify-center rounded-md border text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
            >
              <input
                type="radio"
                name="method"
                value={m}
                checked={method === m}
                onChange={() => setMethod(m)}
                className="sr-only"
              />
              {t(`methods.${m}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {method !== "cash" ? (
        <div className="grid gap-1.5">
          <Label htmlFor="reference">{t("reference")}</Label>
          <Input
            id="reference"
            className="num"
            maxLength={60}
            autoComplete="off"
            spellCheck={false}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </div>
      ) : null}
      <p
        aria-live="polite"
        className={message ? `text-sm font-semibold ${message.tone === "ok" ? "text-money-in" : "text-owed"}` : "sr-only"}
      >
        {message?.text ?? ""}
      </p>
      <Button type="button" size="lg" className="w-full" disabled={pending || readOnly} aria-busy={pending} onClick={submit}>
        {t("recordPayment")}
      </Button>
    </section>
  );
}
