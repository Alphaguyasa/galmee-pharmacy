"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BellPlus, BellRing, Check } from "lucide-react";
import { previewRefillReminder, recordRefillConsent, sendRefillReminder } from "@/actions/refill-reminders";
import { Sheet } from "@/components/galmee/sheet";
import { Button } from "@/components/ui/button";
import { steadily } from "@/lib/galmee/steady";

type Props = {
  customerId: string;
  itemId: string;
  customerName: string;
  consented: boolean;
  recent: boolean;
  hasContact: boolean;
};

/**
 * Reminder control on one refills row: record the customer's yes, preview and send one reminder, or record
 * their stop. The database refuses anything without consent, within 7 days, or without the medicine name.
 */
export function RefillReminderControl({ customerId, itemId, customerName, consented, recent, hasContact }: Props) {
  const t = useTranslations("refills");
  const [sheet, setSheet] = useState<"consent" | "send" | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (recent || notice) {
    return (
      <p className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-money-in" role="status">
        <BellRing className="size-4" aria-hidden />
        {notice ?? t("reminderSent")}
      </p>
    );
  }
  if (!hasContact) return null;

  const close = () => {
    setSheet(null);
    setError(null);
  };
  const fail = (code: string) => setError(t(`reminderError.${code}` as "reminderError.generic"));

  const openSend = () => {
    setSheet("send");
    setPreview(null);
    start(steadily(async () => {
      const text = await previewRefillReminder({ customerId, itemId });
      if (text) setPreview(text);
      else fail("not_found");
    }));
  };

  return (
    <>
      {consented ? (
        <Button type="button" variant="outline" className="h-11" onClick={openSend} aria-label={t("remindFor", { name: customerName })}>
          <BellRing className="size-4" aria-hidden />
          {t("remind")}
        </Button>
      ) : (
        <Button type="button" variant="outline" className="h-11" onClick={() => setSheet("consent")}>
          <BellPlus className="size-4" aria-hidden />
          {t("consentButton")}
        </Button>
      )}

      <Sheet open={sheet === "consent"} onClose={close} title={t("consentTitle")} closeLabel={t("close")}>
        <div className="grid gap-3">
          <p>{t("consentAsk", { name: customerName })}</p>
          <p className="text-sm text-muted-foreground">{t("consentNote")}</p>
          {error ? <p className="text-sm font-semibold text-urgent" role="alert">{error}</p> : null}
          <Button
            type="button"
            className="h-12"
            disabled={pending}
            onClick={() =>
              start(steadily(async () => {
                const r = await recordRefillConsent({ customerId, on: true });
                if (r.ok) close();
                else fail(r.code);
              }))
            }
          >
            <Check className="size-4" aria-hidden />
            {t("consentYes")}
          </Button>
        </div>
      </Sheet>

      <Sheet open={sheet === "send"} onClose={close} title={t("sendTitle")} closeLabel={t("close")}>
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t("sendIntro", { name: customerName })}</p>
          <blockquote className="rounded-md border bg-band p-3 break-words" aria-busy={!preview && !error}>
            {preview ?? "…"}
          </blockquote>
          {error ? <p className="text-sm font-semibold text-urgent" role="alert">{error}</p> : null}
          <Button
            type="button"
            className="h-12"
            disabled={pending || !preview}
            onClick={() =>
              start(steadily(async () => {
                const r = await sendRefillReminder({ customerId, itemId });
                if (r.ok) {
                  setNotice(r.channel === "sms" ? t("queuedSms") : t("queuedTelegram"));
                  close();
                } else fail(r.code);
              }))
            }
          >
            <BellRing className="size-4" aria-hidden />
            {t("send")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            disabled={pending}
            onClick={() =>
              start(steadily(async () => {
                const r = await recordRefillConsent({ customerId, on: false });
                if (r.ok) close();
                else fail(r.code);
              }))
            }
          >
            {t("consentStop")}
          </Button>
        </div>
      </Sheet>
    </>
  );
}

/** Customer page: whether this customer said yes to refill reminders, with the yes / stop buttons. */
export function RefillConsentCard({ customerId, customerName, consented }: { customerId: string; customerName: string; consented: boolean }) {
  const t = useTranslations("refills");
  const [on, setOn] = useState(consented);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (next: boolean) =>
    start(steadily(async () => {
      const r = await recordRefillConsent({ customerId, on: next });
      if (r.ok) {
        setOn(next);
        setAsking(false);
        setError(null);
      } else setError(t(`reminderError.${r.code}` as "reminderError.generic"));
    }));

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-card p-3">
      <p className="min-w-0 flex-1 basis-44 text-sm">
        {on ? <BellRing className="mr-1.5 inline size-4 text-money-in" aria-hidden /> : null}
        {on ? t("consentOn") : t("consentOff")}
      </p>
      {on ? (
        <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => save(false)}>
          {t("consentStop")}
        </Button>
      ) : (
        <Button type="button" variant="outline" className="h-11" onClick={() => setAsking(true)}>
          <BellPlus className="size-4" aria-hidden />
          {t("consentButton")}
        </Button>
      )}
      {error && !asking ? <p className="basis-full text-sm font-semibold text-urgent" role="alert">{error}</p> : null}
      <Sheet open={asking} onClose={() => setAsking(false)} title={t("consentTitle")} closeLabel={t("close")}>
        <div className="grid gap-3">
          <p>{t("consentAsk", { name: customerName })}</p>
          <p className="text-sm text-muted-foreground">{t("consentNote")}</p>
          {error ? <p className="text-sm font-semibold text-urgent" role="alert">{error}</p> : null}
          <Button type="button" className="h-12" disabled={pending} onClick={() => save(true)}>
            <Check className="size-4" aria-hidden />
            {t("consentYes")}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
