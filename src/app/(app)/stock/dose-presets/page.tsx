import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { DosePresetsScreen } from "@/components/stock/dose-presets";
import { listAllDosePresets, listDosePresets } from "@/server/dal/dose-labels";
import { getSession } from "@/server/dal/session";

/** Owners and managers keep the common regimens offered on the dose-label form. */
export default async function DosePresetsPage() {
  const [{ profile }, t] = await Promise.all([getSession(), getTranslations("dosePresets")]);
  const canEdit = profile.role === "owner" || profile.role === "manager";
  let presets = canEdit ? await listAllDosePresets() : [];
  if (canEdit && presets.length === 0) {
    // A business that never made a label gets the common regimens once, as the label form would.
    await listDosePresets();
    presets = await listAllDosePresets();
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      {canEdit ? <DosePresetsScreen presets={presets} /> : <p className="text-muted-foreground">{t("onlyOwners")}</p>}
    </div>
  );
}
