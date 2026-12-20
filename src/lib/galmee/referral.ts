/**
 * Referral codes and the one-line receipt footer that carries them.
 *
 * A code is a two-letter trade prefix and four characters that are easy to say over
 * the phone (no 0/O, 1/I/L): e.g. `JM-K4T9` for a wholesaler. Codes are issued by the
 * server; this file only checks their shape and writes the line. The line goes on a
 * receipt only when the business has switched it on, so callers pass `enabled`.
 */

export type ReferralLang = "am" | "om" | "en";

/** Trade prefix per Galmee app (wholesale uses "JM" for jumla, the word owners use). */
export const REFERRAL_PREFIX = {
  wholesale: "JM",
  pharmacy: "PH",
  school: "SC",
  garage: "GR",
  clinic: "CL",
  hotel: "HT",
  transport: "TR",
  coffee: "CF",
  driving: "DR",
  rentals: "RN",
} as const;

export const REFERRAL_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const PREFIXES = new Set<string>(Object.values(REFERRAL_PREFIX));
const BODY = new RegExp(`^[${REFERRAL_ALPHABET}]{4}$`);

/** Accepts what a person might type (spaces, lower case, no dash) and returns the canonical code, or null. */
export function normalizeReferralCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[\s_-]+/g, "");
  if (raw.length !== 6) return null;
  const prefix = raw.slice(0, 2);
  const body = raw.slice(2);
  if (!PREFIXES.has(prefix) || !BODY.test(body)) return null;
  return `${prefix}-${body}`;
}

export function isReferralCode(input: string): boolean {
  return normalizeReferralCode(input) === input;
}

const LINE: Record<ReferralLang, (code: string) => string> = {
  am: (code) => `ገልሜ — የነጋዴ ደብተር በስልክ። በኮድ ${code} ሲመዘገቡ ለሁለታችሁም ነፃ ወር።`,
  om: (code) => `Galmee — galmee daldalaa bilbila irratti. Koodii ${code} fayyadamuun yoo galmooftan, lamaan keessanuu ji'a tokko bilisaan.`,
  en: (code) => `Galmee — the business book on your phone. Sign up with code ${code} and you both get a free month.`,
};

/**
 * The footer line for a receipt, or null when the business has it switched off or the
 * code is not a valid one (a broken code is never printed).
 */
export function referralFooterLine(opts: { enabled: boolean; code: string | null | undefined; lang: string }): string | null {
  if (!opts.enabled || !opts.code) return null;
  const code = normalizeReferralCode(opts.code);
  if (!code) return null;
  const lang: ReferralLang = opts.lang === "am" || opts.lang === "om" ? opts.lang : "en";
  return LINE[lang](code);
}
