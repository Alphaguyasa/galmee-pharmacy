"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useReportError } from "@/components/errors/use-report-error";

export default function StockError({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  const t = useTranslations("stock");
  const tCommon = useTranslations("common");
  return (
    <div className="grid justify-items-start gap-3 rounded-md border p-5" role="alert">
      <p>{t("loadError")}</p>
      <Button size="lg" onClick={() => retry()}>
        {tCommon("retry")}
      </Button>
    </div>
  );
}
