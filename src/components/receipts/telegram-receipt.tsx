"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { inviteCustomerToTelegram, sendReceiptToTelegram } from "@/actions/receipts";
import { ReceiptQr } from "@/components/galmee/receipt-qr";
import { Button } from "@/components/ui/button";

type Props = {
  saleId: string;
  customerName: string;
  onTelegram: boolean;
  sends: number;
  limit: number;
  canInvite: boolean;
};

/**
 * Telegram on the receipt screen. Customer on Telegram: "Send to Telegram" (up to the limit).
 * Not yet: owner or manager gets a one-time link and QR for the customer to open; staff see who can make one.
 */
export function TelegramReceipt({ saleId, customerName, onTelegram, sends, limit, canInvite }: Props) {
  const t = useTranslations("receipt.telegram");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const atLimit = sends >= limit;

  function send() {
    setMessage(null);
    startTransition(async () => {
      try {
        const r = await sendReceiptToTelegram(saleId);
        setMessage(r.ok ? { tone: "ok", text: t("sent", { name: customerName }) } : { tone: "error", text: t(`errors.${r.code}`) });
      } catch {
        setMessage({ tone: "error", text: t("errors.offline") });
      }
    });
  }

  function invite() {
    setMessage(null);
    startTransition(async () => {
      try {
        const r = await inviteCustomerToTelegram(saleId);
        if (r.ok) setLink(r.url);
        else setMessage({ tone: "error", text: t("errors.invite") });
      } catch {
        setMessage({ tone: "error", text: t("errors.offline") });
      }
    });
  }

  return (
    <section aria-labelledby="telegram-receipt-title" className="grid gap-3 rounded-lg border bg-card p-4 print:hidden">
      <h2 id="telegram-receipt-title" className="font-semibold">
        {t("title")}
      </h2>

      {onTelegram ? (
        <>
          <p className="text-sm text-muted-foreground">
            {atLimit ? t("limitReached", { limit }) : sends > 0 ? t("sentBefore", { count: sends }) : t("bound", { name: customerName })}
          </p>
          <Button type="button" onClick={send} disabled={pending || atLimit} aria-busy={pending || undefined}>
            <Send aria-hidden="true" />
            {pending ? t("sending") : t("send")}
          </Button>
        </>
      ) : canInvite ? (
        link ? (
          <div className="grid gap-2 text-center">
            <ReceiptQr value={link} size={168} label={t("qrLabel")} />
            <p className="text-sm">{t("inviteSteps", { name: customerName })}</p>
            <a href={link} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold break-all text-primary underline">
              {link}
            </a>
            <p className="text-xs text-muted-foreground">{t("inviteExpiry")}</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("notBound", { name: customerName })}</p>
            <Button type="button" variant="outline" onClick={invite} disabled={pending} aria-busy={pending || undefined}>
              {pending ? t("making") : t("invite")}
            </Button>
          </>
        )
      ) : (
        <p className="text-sm text-muted-foreground">{t("notBoundStaff", { name: customerName })}</p>
      )}

      <p role="status" aria-live="polite" className={message ? `text-sm font-semibold ${message.tone === "ok" ? "text-money-in" : "text-owed"}` : "sr-only"}>
        {message?.text}
      </p>
    </section>
  );
}
