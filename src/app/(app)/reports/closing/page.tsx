import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { readLate } from "@/components/galmee/late-day";
import { UnsentDay } from "@/components/galmee/unsent-day";
import { ClosingSlip } from "@/components/reports/closing-slip";
import type { Locale } from "@/i18n/config";
import { addisToday, formatEthiopianDate, isIsoDay } from "@/lib/ethiopian-date";
import { drawerCash, moveStrings, moveTotals } from "@/lib/galmee/cash-moves";
import { lateDay, lateDayStrings, lateSum } from "@/lib/galmee/late-day";
import { listCashMoves } from "@/server/dal/cash-moves";
import { getClosingByStaff, getDailyClosing } from "@/server/dal/reports";
import { getSession } from "@/server/dal/session";

/** The daily closing on one strip of paper, with the counted drawer, to sign and keep. */
export default async function ClosingSlipPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const today = addisToday();
  const { day } = z
    .object({ day: z.string().refine((d) => isIsoDay(d) && d <= today).catch(today) })
    .parse({ day: today, ...(await searchParams) });
  const [{ profile, tenant }, closing, sellers, cashMoves, late, t, locale] = await Promise.all([
    getSession(),
    getDailyClosing(day),
    getClosingByStaff(day),
    listCashMoves(day, day),
    readLate(day),
    getTranslations("reports"),
    getLocale() as Promise<Locale>,
  ]);
  // Staff see only their own moves, so for them the drawer is what the sales brought in, as on the closing screen.
  const moved = moveTotals(profile.role === "staff" ? [] : cashMoves);
  const s = moveStrings(locale);
  const { cameLater, fromEarlier } = lateDay(late.rows, day);
  const words = lateDayStrings(locale);

  return (
    <div className="grid gap-5">
      <div className="grid gap-2 print:hidden">
        <Link href={day === today ? "/reports" : `/reports?day=${day}`} className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("slipTitle")}</h1>
      </div>
      <UnsentDay lang={locale} />
      <ClosingSlip
        data={{
          business: tenant.name,
          day: formatEthiopianDate(day, locale),
          salesCount: closing.salesCount,
          methods: closing.rows
            .filter((r) => r.method !== "credit" && (r.method === "cash" || r.salesCollected + r.repayments > 0))
            .map((r) => ({ label: t(`methods.${r.method}`), amount: Math.round((r.salesCollected + r.repayments) * 100) / 100 })),
          credit: closing.creditGiven,
          returned: [
            { label: t("slipReturnedCash"), amount: closing.returns.cashBack, minus: true },
            { label: t("slipReturnedOther"), amount: Math.round((closing.returns.moneyBack - closing.returns.cashBack) * 100) / 100, minus: true },
          ].filter((r) => r.amount > 0),
          moves: [
            ...(moved.cashIn > 0 ? [{ label: s.kind.float, amount: moved.cashIn }] : []),
            ...(moved.cashOut > 0 ? [{ label: s.title, amount: moved.cashOut, minus: true }] : []),
          ],
          drawer: drawerCash(closing.cashIn, moved),
          late: [
            ...(cameLater.length > 0 ? [{ label: words.cameLater(cameLater.length), amount: lateSum(cameLater) }] : []),
            ...(fromEarlier.length > 0 ? [{ label: words.fromEarlier(fromEarlier.length), amount: lateSum(fromEarlier) }] : []),
          ],
          sellers: sellers.map((p) => ({ name: p.name, salesCount: p.salesCount, total: p.salesTotal })),
        }}
      />
    </div>
  );
}
