import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { addisToday } from "@/lib/ethiopian-date";
import { cashMoveSheet } from "@/lib/galmee/cash-moves";
import { tenantExportSheets } from "@/lib/tenant-export";
import { buildXlsx } from "@/lib/xlsx";
import { listCashMoves } from "@/server/dal/cash-moves";
import { EXPORT_ROW_CAP, exportTenantData } from "@/server/dal/export";
import { hasRecentAuth } from "@/server/dal/reauth";

/** Every record of this pharmacy as one Excel workbook. Owner only (checked in the DAL), password typed within 15 minutes. */
export async function GET() {
  if (!(await hasRecentAuth())) {
    const t = await getTranslations("export");
    return new Response(t("reauth"), {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
    });
  }
  const [result, t, locale] = await Promise.all([exportTenantData(), getTranslations("export"), getLocale() as Promise<Locale>]);
  if (!result.ok) {
    return new Response(t("error"), {
      status: result.code === "forbidden" ? 403 : 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
    });
  }

  const sheets = tenantExportSheets(result.data, (key, values) => t(key, values), locale, new Date().toISOString(), EXPORT_ROW_CAP);
  const file = buildXlsx([...sheets, cashMoveSheet(await listCashMoves("2020-01-01", addisToday()), locale)]);

  return new Response(file.buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="galmee-pharmacy-all-data-${addisToday()}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
