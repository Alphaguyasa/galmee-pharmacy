import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, EyeOff } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import type { Locale } from "@/i18n/config";
import { itemName } from "@/lib/format";
import { listHiddenItems } from "@/server/dal/medicine";
import { getSession } from "@/server/dal/session";

export default async function HiddenMedicinesPage() {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const [items, t, locale] = await Promise.all([
    listHiddenItems(),
    getTranslations("medicine"),
    getLocale() as Promise<Locale>,
  ]);

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-1">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("hiddenTitle")}</h1>
        {items.length > 0 ? <p className="text-sm text-muted-foreground">{t("hiddenExplain")}</p> : null}
      </div>
      {items.length === 0 ? (
        <EmptyState icon={EyeOff} message={t("hiddenEmpty")} />
      ) : (
        <ListSheet>
          {items.map((i) => {
            const name = itemName(i.names, locale);
            return <ListRow key={i.id} href={`/stock/${i.id}`} title={name} sub={name !== i.names.en ? i.names.en : undefined} />;
          })}
        </ListSheet>
      )}
    </div>
  );
}
