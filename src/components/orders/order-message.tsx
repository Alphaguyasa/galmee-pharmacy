"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, MessageSquareText, Send } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  orderMessage,
  SMS_COMFORT_CHARS,
  smsHref,
  smsPhone,
  telegramShareHref,
  type MessageLang,
  type MessageLine,
} from "@/lib/supplier-order-message";
import { cn } from "@/lib/utils";

const LANGS: MessageLang[] = ["am", "om", "en"];

/**
 * "Send the order to the supplier": the order as text in the language the supplier reads, with copy,
 * SMS (when the supplier has a mobile number) and Telegram share. Nothing is sent from the app itself.
 */
export function OrderMessage({
  defaultLang,
  pharmacyName,
  supplierName,
  supplierPhone,
  perLang,
  notes,
}: {
  defaultLang: MessageLang;
  pharmacyName: string;
  supplierName: string;
  supplierPhone: string | null;
  perLang: Record<MessageLang, { date: string; expected: string | null; lines: MessageLine[] }>;
  notes: string | null;
}) {
  const t = useTranslations("orders");
  const [lang, setLang] = useState<MessageLang>(defaultLang);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const v = perLang[lang];
  const text = orderMessage({ lang, pharmacyName, supplierName, date: v.date, expected: v.expected, lines: v.lines, notes });
  const phone = smsPhone(supplierPhone);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }

  return (
    <section className="grid gap-3" aria-labelledby="order-message-heading">
      <h2 id="order-message-heading" className="font-semibold">
        {t("messageHeading")}
      </h2>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1 w-full text-sm text-muted-foreground">{t("messageLanguage")}</legend>
        {LANGS.map((l) => (
          <label
            key={l}
            className={cn("flex min-h-12 cursor-pointer items-center gap-2 rounded-md border px-3", lang === l && "border-primary bg-band font-semibold")}
          >
            <input type="radio" name="order-message-lang" value={l} checked={lang === l} onChange={() => (setLang(l), setCopied(null))} className="size-5" />
            {t(`messageLang.${l}`)}
          </label>
        ))}
      </fieldset>
      <label className="sr-only" htmlFor="order-message-text">
        {t("messageHeading")}
      </label>
      <textarea
        id="order-message-text"
        readOnly
        value={text}
        rows={Math.min(14, text.split("\n").length + 1)}
        className="w-full rounded-md border bg-card p-3 text-sm leading-relaxed"
      />
      {text.length > SMS_COMFORT_CHARS ? <p className="text-sm text-muted-foreground">{t("messageLong")}</p> : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <Button type="button" size="lg" variant="outline" onClick={() => void copy()}>
          <Copy aria-hidden /> {t("messageCopy")}
        </Button>
        {phone ? (
          <a href={smsHref(phone, text)} className={cn(buttonVariants({ size: "lg", variant: "outline" }))}>
            <MessageSquareText aria-hidden /> {t("messageSms")}
          </a>
        ) : null}
        <a href={telegramShareHref(text)} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "lg", variant: "outline" }))}>
          <Send aria-hidden /> {t("messageTelegram")}
        </a>
      </div>
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
        {copied === "yes" ? t("messageCopied") : copied === "no" ? t("messageCopyFailed") : !phone ? t("messageNoPhone") : null}
      </p>
    </section>
  );
}
