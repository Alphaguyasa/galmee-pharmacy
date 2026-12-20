/**
 * Which book is this? The demo business is a practice book: sample data that is safe to
 * break, and every screen says so. A real business, in its first 7 days, says plainly that
 * it is the real book, so nobody "practises" on real money. After 7 days nothing is shown.
 *
 * A practice book is the business named exactly "Galmee <App> Demo" (the only name the demo
 * loaders accept). Pure and framework-free so every app copies it unchanged.
 */

export type BookKind = { kind: "practice" } | { kind: "real-new"; daysLeft: number };

export const REAL_BOOK_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const PRACTICE_NAME = /^Galmee [A-Za-z][A-Za-z ]{0,30} Demo$/;

export function isPracticeBook(tenantName: string): boolean {
  return PRACTICE_NAME.test(tenantName);
}

/**
 * The book's kind for the banner, or null when nothing should be shown.
 * `createdAt` is the business's creation time (ISO string); a missing or unreadable one, or
 * one in the future, shows nothing rather than a wrong count.
 */
export function bookKind(tenantName: string, createdAt: string | null | undefined, now: Date = new Date()): BookKind | null {
  if (isPracticeBook(tenantName)) return { kind: "practice" };
  if (!createdAt) return null;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return null;
  const age = now.getTime() - created;
  if (age < 0 || age >= REAL_BOOK_DAYS * DAY_MS) return null;
  return { kind: "real-new", daysLeft: Math.max(1, Math.ceil((REAL_BOOK_DAYS * DAY_MS - age) / DAY_MS)) };
}

export type BookStrings = { stop: string; practice: string; practiceHelp: string; realNew: string; realNewHelp: string; dismiss: string };

const STRINGS: Record<"am" | "om" | "en", BookStrings> = {
  am: {
    stop: "።",
    practice: "የልምምድ መዝገብ",
    practiceHelp: "እዚህ ያለው ሁሉ ናሙና ነው፤ እውነተኛ ገንዘብ አይደለም። ያለ ፍርሃት ይለማመዱ።",
    realNew: "ይህ የእርስዎ እውነተኛ መዝገብ ነው",
    realNewHelp: "እዚህ የሚመዘገብ ሽያጭ፣ ክፍያና ዕዳ ሁሉ እውነተኛ ነው።",
    dismiss: "ገባኝ",
  },
  om: {
    stop: ".",
    practice: "Galmee shaakalaa",
    practiceHelp: "Wanti asii jiru hundi fakkeenya; maallaqa dhugaa miti. Osoo hin sodaatin shaakalaa.",
    realNew: "Kun galmee keessan isa dhugaati",
    realNewHelp: "Gurgurtaan, kaffaltii fi liqiin asitti galmaa'u hundi dhugaa dha.",
    dismiss: "Hubadheera",
  },
  en: {
    stop: ".",
    practice: "Practice book",
    practiceHelp: "Everything here is sample data, not real money. Practise without fear.",
    realNew: "This is your real book",
    realNewHelp: "Every sale, payment and debt recorded here is real.",
    dismiss: "Got it",
  },
};

export function bookStrings(lang: string): BookStrings {
  return lang === "om" || lang === "en" ? STRINGS[lang] : STRINGS.am;
}

/** localStorage key remembering that this business's real-book note was dismissed. */
export function realBookSeenKey(tenantId: string): string {
  return `galmee-real-book-seen:${tenantId}`;
}
