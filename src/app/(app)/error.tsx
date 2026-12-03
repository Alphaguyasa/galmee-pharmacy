"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useReportError } from "@/components/errors/use-report-error";

/** Any logged-in screen without its own error screen lands here instead of a blank page. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  const t = useTranslations("common");
  return (
    <div className="grid justify-items-start gap-3 rounded-md border p-5" role="alert">
      <p>{t("screenError")}</p>
      <Button size="lg" onClick={() => retry()}>
        {t("retry")}
      </Button>
    </div>
  );
}
