import { ClipboardList } from "lucide-react";
import { formatEthRange, type EthLang } from "@/lib/galmee/eth-calendar";
import { CHECKLIST_STRINGS, fillChecklist, type HolidayChecklist } from "@/lib/galmee/holiday-checklist";
import { HOLIDAY_NAMES, type HolidayWindow } from "@/lib/galmee/holidays";

/**
 * Galmee kit: "Getting ready for <holiday>" card. Shows what sold most around the same feast last year
 * (from `buildHolidayChecklist`), or says plainly that last year has no records yet. No data fetching:
 * the app's adapter reads last year's figures and passes the built checklist in.
 */
export function HolidayLastYear({ checklist, window, lang }: { checklist: HolidayChecklist; window: HolidayWindow; lang: EthLang }) {
  const s = CHECKLIST_STRINGS[lang];
  const holiday = HOLIDAY_NAMES[checklist.code][lang];
  const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  return (
    <section aria-labelledby="holiday-last-year-title" className="grid gap-2 rounded-lg border border-border px-4 py-3 md:max-w-md">
      <h2 id="holiday-last-year-title" className="flex items-center gap-2 font-semibold">
        <ClipboardList className="size-5 text-muted-foreground" aria-hidden />
        {fillChecklist(s.cardTitle, { holiday })}
      </h2>
      {checklist.hasHistory ? (
        <>
          <p className="text-[0.8125rem] text-muted-foreground">
            {fillChecklist(s.intro, { holiday, range: formatEthRange(window.fromDay, window.toDay, lang) })}
          </p>
          <ol className="grid gap-1.5">
            {checklist.items.map((it) => (
              <li key={`${it.name}|${it.unit ?? ""}`} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words">{it.name}</span>
                <span className="num shrink-0 font-semibold">
                  {fmt.format(it.qty)}
                  {it.unit ? <span className="font-normal text-muted-foreground"> {it.unit}</span> : null}
                </span>
              </li>
            ))}
          </ol>
          {checklist.more > 0 ? <p className="text-[0.8125rem] text-muted-foreground">{fillChecklist(s.more, { n: checklist.more })}</p> : null}
          <p className="text-[0.8125rem] font-medium">{s.tail}</p>
        </>
      ) : (
        <p className="text-[0.8125rem] text-muted-foreground">
          {fillChecklist(s.noHistory, { holiday })} {s.noHistoryTail}
        </p>
      )}
    </section>
  );
}
