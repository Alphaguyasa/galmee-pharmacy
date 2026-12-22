"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setMedicineActive } from "@/actions/stock";
import { Button } from "@/components/ui/button";

/** Takes a medicine that is no longer sold off the lists, or puts it back. Easy to undo, so no question first. */
export function HideMedicine({ itemId, active, hasStock }: { itemId: string; active: boolean; hasStock: boolean }) {
  const t = useTranslations("medicine");
  const [error, setError] = useState<"hideNeedsZero" | "errorForbidden" | "errorGeneric" | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    setError(null);
    startTransition(async () => {
      const result = await setMedicineActive({ itemId, active: !active }).catch(
        () => ({ ok: false, code: "generic" }) as const,
      );
      if (result.ok) return;
      setError(result.code === "hasStock" ? "hideNeedsZero" : result.code === "forbidden" ? "errorForbidden" : "errorGeneric");
    });
  }

  return (
    <section className="grid justify-items-start gap-2 border-t pt-4">
      {active ? <p className="text-sm text-muted-foreground">{t(hasStock ? "hideNeedsZero" : "hideHint")}</p> : null}
      {active && hasStock ? null : (
        <Button type="button" variant={active ? "outline" : "default"} disabled={pending} aria-busy={pending} onClick={toggle}>
          {t(active ? "hide" : "show")}
        </Button>
      )}
      <p aria-live="polite" className={error ? "text-sm font-semibold text-urgent" : "sr-only"}>
        {error ? t(error) : ""}
      </p>
    </section>
  );
}
