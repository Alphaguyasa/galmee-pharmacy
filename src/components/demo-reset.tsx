"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { resetDemoAction } from "@/actions/demo";
import { Button } from "@/components/ui/button";
import { steady } from "@/lib/galmee/steady";

/** Before a visit: the practice pharmacy back to its starting state, after a second tap. */
export function DemoReset() {
  const t = useTranslations("demoReset");
  const [state, action, pending] = useActionState(steady(resetDemoAction), undefined);
  return (
    <details className="rounded-md border bg-card p-4 md:max-w-md">
      <summary className="flex min-h-10 cursor-pointer items-center gap-2 font-semibold">
        <RotateCcw className="size-4 shrink-0" aria-hidden />
        {t("title")}
      </summary>
      <form action={action} className="grid gap-3 pt-2">
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
        <Button type="submit" size="lg" variant="destructive" className="h-auto min-h-12 whitespace-normal" disabled={pending} aria-busy={pending}>
          {t("confirm")}
        </Button>
        {state ? (
          <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-sm font-semibold" : "text-sm text-destructive"}>
            {t(state.ok ? "done" : "failed")}
          </p>
        ) : null}
      </form>
    </details>
  );
}
