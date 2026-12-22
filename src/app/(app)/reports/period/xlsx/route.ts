import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { addisToday, formatEthiopianDate } from "@/lib/ethiopian-date";
import { itemName } from "@/lib/format";
import { monthWorkbook } from "@/lib/month-workbook";
import { resolvePeriod } from "@/lib/report-period";
import { buildXlsx } from "@/lib/xlsx";
import { getFullProfit } from "@/server/dal/profit";
import { getSalesByDay } from "@/server/dal/reports";
import { getSession } from "@/server/dal/session";

/** The week or Ethiopian month as an Excel file with the earnings, for owners and managers (their accountant). */
export async function GET(request: Request) {
  const { profile, tenant } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return new Response(null, { status: 403 });
  const period = resolvePeriod(Object.fromEntries(new URL(request.url).searchParams), addisToday());
  const locale = (await getLocale()) as Locale;
  const [days, full, t, tProfit, tMedicine, tDay] = await Promise.all([
    getSalesByDay(period.from, period.to),
    getFullProfit(period.from, period.to),
    getTranslations("reports.workbook"),
    getTranslations("profit"),
    getTranslations("medicine"),
    getTranslations("reports.csv"),
  ]);
  const date = (d: string) => formatEthiopianDate(d, locale, { withEra: false });
  const sheets = monthWorkbook({
    business: tenant.name,
    period: `${date(period.from)} – ${date(period.to)} (${period.from} – ${period.to})`,
    days: days.map((d) => ({ ...d, ethiopian: date(d.day) })),
    profit: full?.profit ?? null,
    nameOf: (id) => {
      const names = full?.names.get(id);
      return names ? itemName(names, locale) : t("unnamed");
    },
    labels: {
      sheet: { summary: t("summary"), days: t("days"), medicines: t("medicines") },
      business: t("business"), period: t("period"), amount: t("amount"), medicine: t("medicine"), total: t("total"),
      profit: {
        sold: tProfit("sold"), cost: tProfit("cost"), unknownCost: tProfit("unknownCost"), earned: tProfit("earned"), percent: t("percent"),
        lostTotal: tProfit("lostTotal"), returned: t("returned"), explain: tProfit("explain"), tooMany: tProfit("tooMany"),
      },
      loss: {
        expired: tMedicine("kinds.expired"), damaged: tMedicine("kinds.damaged"), lost: tMedicine("kinds.lost"), count: tMedicine("kinds.count"), other: tMedicine("kinds.other"),
      },
      day: {
        date: tDay("date"), ethiopianDate: tDay("ethiopianDate"), sales: tDay("sales"), salesTotal: tDay("salesTotal"), takenIn: tDay("takenIn"), cash: tDay("cash"),
        repayments: tDay("repayments"), credit: tDay("credit"), returned: tDay("returned"),
      },
    },
  });
  return new Response(buildXlsx(sheets).buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="galmee-pharmacy-${period.from}-to-${period.to}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
