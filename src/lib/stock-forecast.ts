/**
 * "When does it run out?" for the stock list.
 *
 * Daily demand is the same smoothed average as the nightly stock-out insight (EWMA, α 0.15, over the last
 * 90 Addis Ababa days, days without sales count as 0). With 8 weeks or more of sales history the walk forward is
 * weekday-aware: each weekday gets its own share of the week (from the last 8 full weeks, kept between 0.3× and
 * 3× an average day), so a shop that sells double on Fridays sees the stock-out day move earlier when a Friday is
 * coming. Below 28 days of history, or under 0.05 a day, there is no forecast at all: no guesses.
 *
 * Days are "YYYY-MM-DD" strings in Addis Ababa time.
 */

export const LEAD_DAYS = 7;
const ALPHA = 0.15;
const WINDOW = 90;
const MIN_HISTORY_DAYS = 28;
const WEEKDAY_HISTORY_DAYS = 56;
const MIN_PER_DAY = 0.05;

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday, like Date.getUTCDay
export type StockForecast = {
  /** Whole days until it runs out (0 = today). */
  days: number;
  /** The day it runs out, YYYY-MM-DD. */
  date: string;
  weekday: Weekday;
  perDay: number;
  onHand: number;
  /** Set when the weekday pattern moved the day: the weekday that sells most and how many times an average day. */
  peak: { weekday: Weekday; factor: number } | null;
};

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}
function weekdayOf(day: string): Weekday {
  return new Date(`${day}T00:00:00Z`).getUTCDay() as Weekday;
}

/** EWMA daily demand as of `today` (yesterday weighs most). `sold` maps day -> quantity sold that day. */
export function ewmaPerDay(sold: Map<string, number>, today: string): number {
  let v = 0;
  for (const [day, qty] of sold) {
    const ago = diffDays(addDays(today, -1), day);
    if (ago < 0 || ago >= WINDOW || !(qty > 0)) continue;
    v += ALPHA * Math.pow(1 - ALPHA, ago) * qty;
  }
  return v;
}

/** Share of an average day per weekday over the last 8 full weeks before today, or null with too little history. */
export function weekdayFactors(sold: Map<string, number>, today: string, firstSaleDay: string): number[] | null {
  if (diffDays(today, firstSaleDay) < WEEKDAY_HISTORY_DAYS) return null;
  const totals = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 1; i <= WEEKDAY_HISTORY_DAYS; i++) {
    const day = addDays(today, -i);
    totals[weekdayOf(day)] += sold.get(day) ?? 0;
  }
  const mean = totals.reduce((a, b) => a + b, 0) / 7;
  if (mean <= 0) return null;
  return totals.map((t) => Math.min(3, Math.max(0.3, t / mean)));
}

export function forecastStockOut(input: { sold: Map<string, number>; onHand: number; today: string }): StockForecast | null {
  const { sold, onHand, today } = input;
  if (!(onHand > 0)) return null;
  const days = [...sold.entries()].filter(([, q]) => q > 0).map(([d]) => d).sort();
  if (days.length === 0) return null;
  const first = days[0];
  if (diffDays(addDays(today, -1), first) < MIN_HISTORY_DAYS - 1) return null;
  const perDay = ewmaPerDay(sold, today);
  if (perDay < MIN_PER_DAY) return null;

  const factors = weekdayFactors(sold, today, first);
  let left = onHand;
  let n = 0;
  // walk forward day by day (a year at most): the stock-out day is the one whose sales finish what is on hand
  for (; n < 366; n++) {
    left -= perDay * (factors ? factors[weekdayOf(addDays(today, n))] : 1);
    if (left <= perDay * 0.001) break; // a crumb left by rounding does not add a day
  }
  const date = addDays(today, n);
  let peak: StockForecast["peak"] = null;
  if (factors) {
    const top = factors.indexOf(Math.max(...factors)) as Weekday;
    if (factors[top] >= 1.3) peak = { weekday: top, factor: Math.round(factors[top] * 10) / 10 };
  }
  return { days: n, date, weekday: weekdayOf(date), perDay, onHand, peak };
}

const WEEKDAYS: Record<"am" | "om" | "en", string[]> = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  am: ["እሑድ", "ሰኞ", "ማክሰኞ", "ረቡዕ", "ሐሙስ", "ዓርብ", "ቅዳሜ"],
  om: ["Dilbata", "Wiixata", "Qibxata", "Roobii", "Kamiisa", "Jimaata", "Sanbata"],
};
const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

/** The chip text: short, for the stock list. */
export function forecastChip(f: StockForecast, lang: string): string {
  const l = lang === "am" || lang === "om" ? lang : "en";
  const wd = WEEKDAYS[l][f.weekday];
  if (f.days === 0) return l === "am" ? "ዛሬ ያልቃል" : l === "om" ? "Har'a dhuma" : "Runs out today";
  return l === "am" ? `በ${f.days} ቀን ያልቃል (${wd})` : l === "om" ? `Guyyaa ${f.days} keessatti dhuma (${wd})` : `Runs out in ${f.days} day${f.days === 1 ? "" : "s"} (${wd})`;
}

/** The "because": the figures behind the chip, so the owner can check the arithmetic. */
export function forecastBecause(f: StockForecast, lang: string): string {
  const l = lang === "am" || lang === "om" ? lang : "en";
  const peak = f.peak ? WEEKDAYS[l][f.peak.weekday] : "";
  if (l === "am") {
    return `${fmt(f.onHand)} ቀርቷል፤ በቀን በአማካይ ${fmt(f.perDay)} ይሸጣል።` + (f.peak ? ` ${peak} ከተራ ቀን ×${fmt(f.peak.factor)} ይሸጣል።` : "") + " ይጠበቃል እንጂ እርግጥ አይደለም።";
  }
  if (l === "om") {
    return `${fmt(f.onHand)} hafe; guyyaatti giddugaleessaan ${fmt(f.perDay)} gurgurama.` + (f.peak ? ` ${peak} guyyaa idilee irra ×${fmt(f.peak.factor)} gurgurama.` : "") + " Tilmaama malee mirkanaa'aa miti.";
  }
  return `${fmt(f.onHand)} left, selling about ${fmt(f.perDay)} a day.` + (f.peak ? ` ${peak}s sell ×${fmt(f.peak.factor)} an average day.` : "") + " Expected, not certain.";
}
