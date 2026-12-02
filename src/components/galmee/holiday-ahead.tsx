import { PartyPopper } from "lucide-react";
import { formatEthDay, type EthLang } from "@/lib/galmee/eth-calendar";
import { HOLIDAY_STRINGS, holidayAheadItems } from "@/lib/galmee/holidays";

/**
 * Galmee kit: "Holidays ahead" card for an owner's home screen. Lists the holidays in the next `leadDays` days
 * (Ethiopian date, "in N days"), so the busy week before a feast is never a surprise. Renders nothing when no
 * holiday is near. No data fetching: pass Addis Ababa's today (`addisDay()`).
 */
export function HolidayAhead({ today, lang, leadDays = 21 }: { today: string; lang: EthLang; leadDays?: number }) {
  const items = holidayAheadItems(today, lang, leadDays);
  if (items.length === 0) return null;
  const s = HOLIDAY_STRINGS[lang];
  return (
    <section aria-labelledby="holiday-ahead-title" className="grid gap-2 rounded-lg border border-border px-4 py-3 md:max-w-md">
      <h2 id="holiday-ahead-title" className="flex items-center gap-2 font-semibold">
        <PartyPopper className="size-5 text-muted-foreground" aria-hidden />
        {s.title}
      </h2>
      <ul className="grid gap-2">
        {items.map((h) => (
          <li key={`${h.code}-${h.day}`} className="flex items-start justify-between gap-3">
            <span className="grid">
              <span className="font-medium">{h.name}</span>
              <span className="num text-[0.8125rem] text-muted-foreground">
                {formatEthDay(h.day, lang, false)}
                {h.expected ? ` · ${s.moon}` : ""}
              </span>
            </span>
            <span className="num shrink-0 text-[0.8125rem] font-semibold">{h.when}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
