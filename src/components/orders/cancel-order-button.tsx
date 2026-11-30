"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { cancelOrder } from "@/actions/stock";
import { Button } from "@/components/ui/button";

/** Two taps: a cancelled order cannot be reopened, so the owner confirms first. */
export function CancelOrderButton({ orderId }: { orderId: string }) {
  const t = useTranslations("orders");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await cancelOrder({ orderId }).catch(() => ({ ok: false, code: "generic" as const }));
      if (result.ok) {
        setConfirming(false);
        router.refresh();
        return;
      }
      if (result.code === "notOpen") router.refresh();
      setError(
        t(result.code === "notOpen" ? "cancelNotOpen" : result.code === "forbidden" ? "errorForbidden" : "cancelError"),
      );
    });
  }

  return (
    <div className="grid gap-2">
      {confirming ? (
        <>
          <p className="text-sm font-semibold">{t("cancelConfirm")}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={pending}
              aria-busy={pending}
              onClick={confirm}
            >
              {t("cancelYes")}
            </Button>
            <Button type="button" variant="outline" size="lg" disabled={pending} onClick={() => setConfirming(false)}>
              {t("cancelNo")}
            </Button>
          </div>
        </>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="justify-self-start"
          onClick={() => setConfirming(true)}
        >
          {t("cancel")}
        </Button>
      )}
      <p aria-live="polite" className={error ? "text-sm font-semibold text-expiry-red" : "sr-only"}>
        {error ?? ""}
      </p>
    </div>
  );
}
