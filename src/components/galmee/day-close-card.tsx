"use client";

import { useId, useState, useTransition } from "react";
import { Check, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatEthDay, type EthLang } from "@/lib/galmee/eth-calendar";
import { noteActionFromSummary } from "@/components/galmee/habit-ping";
import {
  DAY_CLOSE_STRINGS,
  addisClock,
  closedDayGrid,
  type CloseDayResult,
  type DayClosure,
  type GridCell,
} from "@/lib/galmee/day-close";

/**
 * Galmee kit: "close the day" button + the closed-day grid (closed = tick, not closed = grey, never red).
 * `onClose` is the app's server action (it calls `day_close`). The grid updates as soon as the close is saved.
 */
export function DayCloseCard({
  today,
  initial,
  since,
  lang,
  weeks = 4,
  onClose,
}: {
  today: string;
  initial: DayClosure[];
  since?: string | null;
  lang: EthLang;
  weeks?: number;
  onClose: (day: string) => Promise<CloseDayResult>;
}) {
  const s = DAY_CLOSE_STRINGS[lang];
  const id = useId();
  const [closures, setClosures] = useState<DayClosure[]>(initial);
  const [status, setStatus] = useState<"idle" | "error" | "tooLate" | "offline">("idle");
  const [pending, startTransition] = useTransition();
  const [busyDay, setBusyDay] = useState<string | null>(null);
  const grid = closedDayGrid({ today, closures, weeks, since });
  const todayClose = closures.find((c) => c.day === today);
  const dayLabel = (day: string) => formatEthDay(day, lang, false);

  function close(day: string) {
    setStatus("idle");
    setBusyDay(day);
    startTransition(async () => {
      try {
        const r = await onClose(day);
        if (r.ok) {
          noteActionFromSummary();
          setClosures((list) => [...list.filter((c) => c.day !== r.day), { day: r.day, closedAt: r.closedAt }]);
        }
        else setStatus(r.code === "too_late" ? "tooLate" : "error");
      } catch {
        setStatus("offline");
      }
    });
  }

  function cellLabel(c: GridCell) {
    if (c.state === "closed") return s.cellClosed(dayLabel(c.day), addisClock(c.closedAt!));
    if (c.state === "today") return s.cellToday(dayLabel(c.day));
    if (c.state === "notClosed") return s.cellNotClosed(dayLabel(c.day));
    return "";
  }

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-3 rounded-lg border bg-card p-4 md:max-w-md">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="flex items-center gap-2 font-semibold">
          <NotebookPen className="size-5 text-muted-foreground" aria-hidden />
          {s.title}
        </h2>
        <p className="text-sm text-muted-foreground">{s.intro}</p>
      </div>

      {todayClose ? (
        <p className="flex items-center gap-2 text-sm font-medium">
          <Check className="size-4 text-primary" aria-hidden />
          {s.closedToday(addisClock(todayClose.closedAt))}
        </p>
      ) : null}
      {grid.closable.length > 0 ? (
        <div className="grid gap-2">
          {grid.closable.map((day) => (
            <Button
              key={day}
              type="button"
              variant={day === today ? "default" : "outline"}
              className="h-12 justify-center"
              disabled={pending}
              onClick={() => close(day)}
            >
              {pending && busyDay === day ? s.closing : day === today ? s.closeToday : s.closeDay(dayLabel(day))}
            </Button>
          ))}
        </div>
      ) : null}
      <p role="status" aria-live="polite" className="text-sm empty:hidden">
        {status === "error" ? s.error : status === "tooLate" ? s.tooLate : status === "offline" ? s.offline : ""}
      </p>

      <div className="grid gap-2">
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground" aria-hidden>
          {s.weekdays.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <ol className="grid grid-cols-7 gap-1" aria-label={s.title}>
          {grid.weeks.flat().map((c) => (
            <li
              key={c.day}
              aria-label={cellLabel(c) || undefined}
              aria-hidden={c.state === "none" ? true : undefined}
              className={
                "num flex aspect-square items-center justify-center rounded-md text-xs " +
                (c.state === "closed"
                  ? "bg-primary text-primary-foreground"
                  : c.state === "today"
                    ? "border-2 border-primary font-semibold"
                    : c.state === "notClosed"
                      ? "bg-muted text-muted-foreground"
                      : "text-muted-foreground/40")
              }
            >
              {c.state === "closed" ? <Check className="size-4" aria-hidden /> : c.ethDay}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex flex-wrap items-center gap-3" aria-hidden>
            <span className="flex items-center gap-1">
              <span className="size-3 rounded-sm bg-primary" /> {s.legendClosed}
            </span>
            <span className="flex items-center gap-1">
              <span className="size-3 rounded-sm bg-muted ring-1 ring-border" /> {s.legendNotClosed}
            </span>
            <span className="flex items-center gap-1">
              <span className="size-3 rounded-sm border-2 border-primary" /> {s.legendToday}
            </span>
          </span>
          <span className="num font-medium text-foreground">
            {grid.counted > 0 ? s.summary(grid.closed, grid.counted) : s.none}
          </span>
        </div>
      </div>
    </section>
  );
}
