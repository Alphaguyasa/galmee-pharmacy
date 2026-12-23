import "server-only";
import { dayStartUtc, shiftDay } from "@/lib/galmee/eth-calendar";
import type { HolidayWindow } from "@/lib/galmee/holidays";
import { holidayHistoryRows, type HolidaySoldLine } from "@/lib/holiday-history";
import { keptQty } from "@/lib/net-of-returns";
import type { HolidayHistoryRow } from "@/lib/galmee/holiday-checklist";
import { createClient } from "@/lib/supabase/server";
import { readPages } from "@/lib/read-pages";
import { getSession } from "./session";

/** Sales read for one holiday window (three weeks). A busy pharmacy stays well under this. */
const WINDOW_SALES_CAP = 15000;

/**
 * What sold around last year's feast, read with the caller's own rights (row-level security keeps it
 * inside the caller's business). Owners and managers only: staff do not see sales history.
 */
export async function getHolidayHistory(
  window: HolidayWindow,
  lang: "en" | "am" | "om",
): Promise<{ rows: HolidayHistoryRow[]; capped: boolean } | null> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return null;
  const supabase = await createClient();
  const { rows: sales, capped } = await readPages(
    (from, to) =>
      supabase
        .from("sales")
        .select("id, sale_lines(item_id, qty, ph_sale_return_lines(qty), items(name_en, name_am, name_om, unit))")
        .gte("created_at", dayStartUtc(window.fromDay))
        .lt("created_at", dayStartUtc(shiftDay(window.toDay, 1)))
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    WINDOW_SALES_CAP,
  );
  const lines: HolidaySoldLine[] = sales.flatMap((s) =>
    s.sale_lines.map((l) => ({
      itemId: l.item_id,
      qty: keptQty(l),
      names: { en: l.items?.name_en ?? "", am: l.items?.name_am ?? null, om: l.items?.name_om ?? null },
      unit: l.items?.unit ?? null,
    })),
  ).filter((l) => l.qty > 0);
  return { rows: holidayHistoryRows(lines, lang), capped };
}
