import Link from "next/link";
import { ChevronLeft, ChevronRight, Wallet } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { LateDay } from "@/components/galmee/late-day";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { UnsentDay } from "@/components/galmee/unsent-day";
import { cashDayStrings, type CashDay } from "@/lib/galmee/cash-day";
import { drawerCash, movesByPerson, moveStrings, moveTotals, type CashMove } from "@/lib/galmee/cash-moves";
import type { EthLang } from "@/lib/galmee/eth-calendar";
import { cn } from "@/lib/utils";

const step = "grid size-12 place-items-center rounded-md hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring print:hidden";

/**
 * The day's money for closing the drawer: the cash that should be there, by method and by person, with signature
 * lines on paper. Owners and managers see everyone; for staff pass only their own payments and `mine`.
 * With `moves` (money that left or entered the drawer without a sale) the one figure takes them off and says how; staff
 * see their own payments and their own moves, so their figure is what they themselves should be holding.
 */
export function CashDaySheet({
  lang,
  cash,
  business,
  dayLabel,
  previousHref,
  nextHref,
  mine,
  names,
  methodName,
  currentLabel,
  birr,
  printButton,
  moves = [],
  movesHref,
  day,
}: {
  lang: EthLang;
  cash: CashDay;
  business: string;
  dayLabel: string;
  previousHref: string;
  /** Null when the day shown is today. */
  nextHref: string | null;
  /** The person's own name when they see only what they took in themselves. */
  mine: string | null;
  names: ReadonlyMap<string, string>;
  /** The app's word for a payment method, or null for one it does not name. */
  methodName: (key: string) => string | null;
  /** What money that is not an old balance was for, such as "Visits". Needed only by apps that keep old balances. */
  currentLabel?: string;
  birr: (n: number) => string;
  printButton: React.ReactNode;
  /** The moves of the same day that this person may see. */
  moves?: readonly CashMove[];
  /** The page where a move is written down. */
  movesHref?: string;
  /** The day shown, as YYYY-MM-DD: lists the money of the day that was sent on a later one. */
  day?: string;
}) {
  const t = cashDayStrings(lang);
  const s = moveStrings(lang);
  const counted = moves.filter((m) => m.struckOut === null);
  const moved = moveTotals(counted);
  const drawer = drawerCash(cash.cash, moved);
  const touched = moved.cashIn + moved.cashOut > 0;
  const own = movesByPerson(counted);
  // Shown only when a method has old balances in it; otherwise all of it is for the day's own work.
  const split = (l: { current: number; repaid: number }) => (currentLabel && l.repaid > 0 ? `${currentLabel} ${birr(l.current)} · ${t.oldBalances} ${birr(l.repaid)}` : undefined);

  return (
    <div className="grid grid-cols-1 gap-5 print:p-12">
      <div className="grid gap-1">
        <p className="hidden font-bold print:block">{business}</p>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{mine ? t.titleMine : t.title}</h1>
        {mine ? <p className="font-semibold break-words">{mine}</p> : null}
      </div>
      <nav aria-label={t.pickDay} className="flex items-center justify-between gap-2 rounded-md border bg-card p-1 print:border-0 print:p-0">
        <Link href={previousHref} prefetch={false} className={step} aria-label={t.previousDay}>
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <p className="text-center font-semibold">
          {dayLabel}
          {nextHref === null ? <span className="block text-xs font-normal text-muted-foreground print:hidden">{t.today}</span> : null}
        </p>
        {nextHref === null ? (
          <span className="size-12 print:hidden" aria-hidden />
        ) : (
          <Link href={nextHref} prefetch={false} className={step} aria-label={t.nextDay}>
            <ChevronRight className="size-5" aria-hidden />
          </Link>
        )}
      </nav>
      <UnsentDay lang={lang} />
      {day ? <LateDay lang={lang} day={day} birr={birr} /> : null}

      {movesHref ? (
        <Link href={movesHref} className="inline-flex min-h-11 w-fit items-center text-sm font-medium text-primary underline underline-offset-4 print:hidden">
          {s.link}
        </Link>
      ) : null}
      {cash.count === 0 && counted.length === 0 ? (
        <EmptyState icon={Wallet} message={t.empty} />
      ) : (
        <>
          <MoneySummaryCard
            label={t.drawer}
            figure={birr(drawer)}
            tone={drawer < 0 ? "warn" : "in"}
            sub={
              <>
                {touched ? <span className="block">{s.drawerHow(birr(cash.cash), birr(moved.cashIn), birr(moved.cashOut))}</span> : null}
                {drawer < 0 ? <span className="block font-semibold text-foreground">{s.drawerMinus}</span> : null}
                <span className="block">{t.allMoney(birr(cash.total), cash.count)}</span>
              </>
            }
          />
          {cash.count > 0 ? <Table
            title={t.byMethod}
            heads={[t.method, t.total]}
            rows={cash.methods.map((m) => ({ key: m.key, sub: split(m), cells: [methodName(m.key) ?? t.otherMethod, birr(m.total)] }))}
            foot={[t.total, birr(cash.total)]}
          /> : null}
          {mine || cash.count === 0 ? null : (
            <Table
              title={t.byPerson}
              heads={[t.person, t.cashHeld, t.total]}
              rows={cash.people.map((p) => ({ key: p.key, sub: own.has(p.key) ? s.drawerHow(birr(p.cash), birr(own.get(p.key)!.cashIn), birr(own.get(p.key)!.cashOut)) : undefined, cells: [names.get(p.key) ?? t.noName, birr(p.cash), birr(p.total)] }))}
              foot={[t.total, birr(cash.cash), birr(cash.total)]}
            />
          )}
          {counted.length > 0 ? (
            <Table
              title={s.title}
              heads={[s.what, s.amount]}
              rows={counted.map((m) => ({
                key: m.id,
                sub: [m.note, m.method !== "cash" ? (methodName(m.method) ?? t.otherMethod) : null, m.byName].filter(Boolean).join(" · ") || undefined,
                cells: [m.category ? s.categories[m.category] : s.kind[m.kind], `${m.kind === "float" ? "+" : "−"}${birr(m.amount)}`],
              }))}
            />
          ) : null}
          <p className="text-sm text-muted-foreground">{t.note}</p>
          <div className="hidden grid-cols-2 gap-8 pt-14 print:grid">
            <p className="border-t border-foreground pt-1 text-sm">{t.handedBy}</p>
            <p className="border-t border-foreground pt-1 text-sm">{t.receivedBy}</p>
          </div>
          {printButton}
        </>
      )}
    </div>
  );
}

function Table({ title, heads, rows, foot }: { title: string; heads: string[]; rows: { key: string; sub?: string; cells: string[] }[]; foot?: string[] }) {
  return (
    <section className="grid grid-cols-1 gap-2">
      <h2 className="text-lg font-bold">{title}</h2>
      <div role="region" aria-label={title} tabIndex={0} className="overflow-x-auto rounded-md border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              {heads.map((h, i) => (
                <th key={h} scope="col" className={cn("px-2 py-2 align-bottom font-semibold", i > 0 && "text-right")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b">
                <th scope="row" className="px-2 py-2.5 text-left font-medium break-words">
                  {r.cells[0]}
                  {r.sub ? <span className="num block text-xs font-normal text-muted-foreground">{r.sub}</span> : null}
                </th>
                {r.cells.slice(1).map((c, i) => (
                  <td key={i} className="num px-2 py-2.5 text-right whitespace-nowrap">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {foot ? <tfoot>
            <tr className="font-bold">
              <th scope="row" className="px-2 py-2.5 text-left">
                {foot[0]}
              </th>
              {foot.slice(1).map((c, i) => (
                <td key={i} className="num px-2 py-2.5 text-right whitespace-nowrap">
                  {c}
                </td>
              ))}
            </tr>
          </tfoot> : null}
        </table>
      </div>
    </section>
  );
}
