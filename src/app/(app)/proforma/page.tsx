import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { ProformaMaker } from "@/components/galmee/proforma-maker";
import type { Locale } from "@/i18n/config";
import { addisToday } from "@/lib/ethiopian-date";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { newProforma, proformaNumber, proformaStrings } from "@/lib/galmee/proforma";
import { sellableCatalogue } from "@/server/dal/sales";
import { getSession } from "@/server/dal/session";

/** A price offer for a clinic, an office or an NGO, with the pharmacy's own medicines and prices to pick from. */
export default async function ProformaPage() {
  const locale = (await getLocale()) as Locale;
  const [{ tenant, userId }, medicines, t, tStock] = await Promise.all([getSession(), sellableCatalogue(), getTranslations("customers"), getTranslations("stock")]);
  const today = addisToday();
  const s = proformaStrings(locale);
  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);
  // The English name, as on the box: that is the one a buying office compares. The other names still find it.
  const prices = medicines
    .filter((m) => m.price > 0)
    .map((m) => ({
      name: m.unit ? `${m.names.en} (${unitLabel(m.unit)})` : m.names.en,
      price: m.price,
      find: [m.names.am, m.names.om, m.sku].filter(Boolean).join(" "),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5 print:max-w-none">
      <div className="grid gap-1 print:hidden">
        <Link href="/customers" className="inline-flex min-h-11 w-fit items-center gap-2 text-sm text-primary">
          <ArrowLeft className="size-4" aria-hidden />
          {t("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{s.title}</h1>
        <p className="text-muted-foreground">{s.intro}</p>
      </div>
      <ProformaMaker
        lang={locale}
        scope={`pharmacy:${tenant.id}:${userId}`}
        today={today}
        business={{ name: tenant.name, logoUrl: tenant.logoUrl }}
        start={newProforma({ number: proformaNumber(isoToEth(today), 1), lang: locale })}
        prices={prices}
      />
    </div>
  );
}
