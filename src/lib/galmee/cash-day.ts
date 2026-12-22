/**
 * The money taken in on one day, by payment method and by the person who took it, for closing the drawer.
 * Sums are kept in cents. Self-contained, so every Galmee app copies it unchanged; the words for "current" money
 * (visits, stays, jobs) come from the app.
 */
export type CashPayment = { userId: string | null; amount: number; method: string; /** For today's work (a visit, a stay, a job), not an old balance paid back. */ current: boolean };
export type CashLine = { key: string; current: number; repaid: number; total: number };
export type PersonLine = CashLine & { cash: number };
export type CashDay = { count: number; current: number; repaid: number; total: number; cash: number; methods: CashLine[]; people: PersonLine[] };

/** Cash first, because that is what is counted in the drawer; the others by amount. */
export function cashDay(payments: readonly CashPayment[]): CashDay {
  const methods = new Map<string, CashLine>();
  const people = new Map<string, PersonLine>();
  const all = { current: 0, repaid: 0, total: 0, cash: 0 };
  for (const p of payments) {
    const cents = Math.round(p.amount * 100);
    const part = p.current ? "current" : "repaid";
    const m = methods.get(p.method) ?? { key: p.method, current: 0, repaid: 0, total: 0 };
    const who = p.userId ?? "";
    const u = people.get(who) ?? { key: who, current: 0, repaid: 0, total: 0, cash: 0 };
    for (const row of [m, u, all]) {
      row[part] += cents;
      row.total += cents;
    }
    if (p.method === "cash") {
      u.cash += cents;
      all.cash += cents;
    }
    methods.set(p.method, m);
    people.set(who, u);
  }
  const birr = <T extends CashLine>(l: T): T => ({ ...l, current: l.current / 100, repaid: l.repaid / 100, total: l.total / 100 });
  return {
    count: payments.length,
    current: all.current / 100,
    repaid: all.repaid / 100,
    total: all.total / 100,
    cash: all.cash / 100,
    methods: [...methods.values()].sort((a, b) => Number(b.key === "cash") - Number(a.key === "cash") || b.total - a.total).map(birr),
    people: [...people.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key)).map((l) => ({ ...birr(l), cash: l.cash / 100 })),
  };
}

const STRINGS = {
  en: {
    title: "Cash of the day",
    titleMine: "Money I took in",
    drawer: "Cash that should be in the drawer",
    byMethod: "By payment method",
    byPerson: "By person",
    method: "Method",
    otherMethod: "Other",
    oldBalances: "Old balances",
    total: "Total",
    person: "Taken in by",
    cashHeld: "Cash",
    noName: "No longer here",
    empty: "No money was taken in on this day.",
    print: "Print for closing",
    handedBy: "Handed over by, signature",
    receivedBy: "Received by, signature",
    link: "Cash of the day",
    linkMine: "My cash today",
    pickDay: "Choose the day",
    previousDay: "Previous day",
    nextDay: "Next day",
    today: "Today",
    note: "Counts every payment on the day it was recorded, not on the day it was owed.",
    allMoney: (amount: string, count: number) => `All money taken in: ${amount} · ${count} ${count === 1 ? "payment" : "payments"}`,
  },
  am: {
    title: "የቀኑ ገንዘብ",
    titleMine: "የተቀበልኩት ገንዘብ",
    drawer: "በመሳቢያው ውስጥ መኖር ያለበት ጥሬ ገንዘብ",
    byMethod: "በክፍያ ዘዴ",
    byPerson: "በተቀባይ ሰው",
    method: "ዘዴ",
    otherMethod: "ሌላ",
    oldBalances: "የቆየ ዱቤ",
    total: "ድምር",
    person: "የተቀበለው",
    cashHeld: "ጥሬ ገንዘብ",
    noName: "አሁን እዚህ የለም",
    empty: "በዚህ ቀን የገባ ገንዘብ የለም።",
    print: "ለመዝጊያ አትም",
    handedBy: "ያስረከበው፣ ፊርማ",
    receivedBy: "የተረከበው፣ ፊርማ",
    link: "የቀኑ ገንዘብ",
    linkMine: "የዛሬ ገንዘቤ",
    pickDay: "ቀኑን ይምረጡ",
    previousDay: "ያለፈው ቀን",
    nextDay: "የሚቀጥለው ቀን",
    today: "ዛሬ",
    note: "እያንዳንዱ ክፍያ በተመዘገበበት ቀን ይቆጠራል።",
    allMoney: (amount: string, count: number) => `በጠቅላላ የገባ ገንዘብ፦ ${amount} · ${count} ክፍያ`,
  },
  om: {
    title: "Maallaqa guyyaa",
    titleMine: "Maallaqa ani fuudhe",
    drawer: "Maallaqa callaa sanduuqa keessa jiraachuu qabu",
    byMethod: "Karaa kaffaltiitiin",
    byPerson: "Nama fuudheen",
    method: "Karaa",
    otherMethod: "Kan biraa",
    oldBalances: "Liqii duraa",
    total: "Ida'ama",
    person: "Kan fuudhe",
    cashHeld: "Callaa",
    noName: "Amma as hin jiru",
    empty: "Guyyaa kana maallaqni seene hin jiru.",
    print: "Cufiinsaaf maxxansi",
    handedBy: "Kan kenne, mallattoo",
    receivedBy: "Kan fuudhe, mallattoo",
    link: "Maallaqa guyyaa",
    linkMine: "Maallaqa koo har'aa",
    pickDay: "Guyyaa filadhu",
    previousDay: "Guyyaa darbe",
    nextDay: "Guyyaa itti aanu",
    today: "Har'a",
    note: "Kaffaltiin hundi guyyaa galmaa'etti lakkaa'ama.",
    allMoney: (amount: string, count: number) => `Waliigala maallaqa seenee: ${amount} · kaffaltii ${count}`,
  },
};

export type CashDayStrings = (typeof STRINGS)["en"];

export function cashDayStrings(lang: string): CashDayStrings {
  return lang === "am" || lang === "om" ? STRINGS[lang] : STRINGS.en;
}
