import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { closeErrorCode, gridStart, toClosures, type CloseDayResult, type DayClosure } from "@/lib/galmee/day-close";
import { getSession } from "./session";

export type DayCloseOverview = { today: string; since: string | null; closures: DayClosure[] };

/**
 * Closed days for the grid (the last `weeks` weeks) and the first day the pharmacy used the app.
 * Returns null when closing the day is not available in this database, so the home screen leaves the card out.
 */
export async function getDayCloseOverview(weeks = 4): Promise<DayCloseOverview | null> {
  const session = await getSession();
  const supabase = await createClient();
  const today = addisDay();
  const [rows, tenant] = await Promise.all([
    supabase
      .from("day_closures")
      .select("business_date, closed_at")
      .gte("business_date", gridStart(today, weeks))
      .order("business_date"),
    supabase.from("tenants").select("created_at").eq("id", session.tenant.id).maybeSingle(),
  ]);
  // Not in this database yet , or unreadable: leave the card out rather than show a wrong grid.
  if (rows.error) return null;
  const created = tenant.data?.created_at;
  return { today, since: typeof created === "string" ? addisDay(new Date(created)) : null, closures: toClosures(rows.data) };
}

/** Closes the pharmacy's book for `day` (today or up to 2 days back; the database checks the bounds again). */
export async function closeBusinessDay(day: string): Promise<CloseDayResult> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("day_close", { p_day: day });
  if (error || typeof data !== "string") return { ok: false, code: closeErrorCode(error?.message) };
  return { ok: true, day, closedAt: data };
}
