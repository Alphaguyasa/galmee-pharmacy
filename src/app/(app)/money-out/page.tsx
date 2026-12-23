import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { recordMove, strikeOutMove } from "@/actions/cash-moves";
import { CashMoveForm, CashMoveList } from "@/components/galmee/cash-moves-card";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/format";
import { LATE_DAYS, expensesByCategory, moveStrings, moveTotals } from "@/lib/galmee/cash-moves";
import { addisDay, formatEthMonth, monthPeriod, shiftDay } from "@/lib/galmee/eth-calendar";
import { listCashMoves } from "@/server/dal/cash-moves";
import { getSession } from "@/server/dal/session";

/** Expenses, what the owner took, what went to the bank and change put in: written down when it happens. */
export default async function MoneyOutPage() {
  const [{ userId, profile }, locale] = await Promise.all([getSession(), getLocale() as Promise<Locale>]);
  const s = moveStrings(locale);
  const manager = profile.role !== "staff";
  const today = addisDay();
  const month = monthPeriod(today);
  const week = shiftDay(today, -LATE_DAYS);
  const moves = await listCashMoves(month.fromDay < week ? month.fromDay : week, today);
  if (moves === null) notFound();
  const recent = moves.filter((m) => m.day >= week);
  const thisMonth = moves.filter((m) => m.day >= month.fromDay);
  const byCategory = expensesByCategory(thisMonth);

  return (
    <div className="grid grid-cols-1 gap-6 md:max-w-xl">
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{s.title}</h1>
        <p className="text-muted-foreground">{s.hint}</p>
      </div>
      <CashMoveForm lang={locale} today={today} manager={manager} onRecord={recordMove} />
      <section aria-labelledby="recent-title" className="grid grid-cols-1 gap-2">
        <h2 id="recent-title" className="text-lg font-bold">{s.list}</h2>
        <CashMoveList
          lang={locale}
          today={today}
          userId={userId}
          manager={manager}
          moves={recent}
          birr={Object.fromEntries(recent.map((m) => [m.id, formatBirr(m.amount, locale)]))}
          onStrikeOut={strikeOutMove}
        />
      </section>
      {manager ? (
        <section aria-labelledby="month-title" className="grid grid-cols-1 gap-2">
          <h2 id="month-title" className="text-lg font-bold">
            {s.month} · {formatEthMonth(month.ethYear, month.ethMonth, locale)}
          </h2>
          {byCategory.length === 0 ? (
            <p className="text-muted-foreground">{s.monthNone}</p>
          ) : (
            <ListSheet>
              {byCategory.map((c) => (
                <ListRow key={c.category} title={s.categories[c.category]} className="items-center" right={<span className="num font-semibold">{formatBirr(c.amount, locale)}</span>} />
              ))}
              <ListRow title={s.total} className="items-center" right={<span className="num font-bold">{formatBirr(moveTotals(thisMonth).expenses, locale)}</span>} />
            </ListSheet>
          )}
        </section>
      ) : null}
    </div>
  );
}
