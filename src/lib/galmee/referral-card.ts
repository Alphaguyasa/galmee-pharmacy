/**
 * The printed referral card (58 mm): what an owner hands to a neighbour or supplier.
 * The business's code in large type, the free-month rule, and how to ask for a demo:
 * the Galmee bot's `/demo` link for this trade and/or a phone number, whichever the
 * app is configured with. Nothing is printed for a code that is not a valid one.
 * Same code shape and pitch as the receipt footer (`referral.ts`).
 */
import { normalizeReferralCode, REFERRAL_PREFIX, type ReferralLang } from "./referral";

export type ReferralTrade = keyof typeof REFERRAL_PREFIX;

export type ReferralCardInput = {
  code: string | null | undefined;
  lang: string;
  trade: ReferralTrade;
  /** The Galmee bot's username without "@" (5-32 letters, digits, underscores); no link when absent or malformed. */
  botUsername?: string | null;
  /** A phone to call for a demo, as printed ("+251 9…" or "09…"); left out when absent or malformed. */
  phone?: string | null;
};

export type ReferralCardModel = {
  lang: ReferralLang;
  brand: string;
  tagline: string;
  codeLabel: string;
  code: string;
  rule: string;
  ask: string | null;
  demoLink: string | null;
  demoText: string | null;
  phoneLine: string | null;
};

const WORDS: Record<ReferralLang, { brand: string; tagline: string; codeLabel: string; rule: string; ask: string; demo: (bot: string) => string; phone: (p: string) => string }> = {
  am: {
    brand: "ገልሜ",
    tagline: "የነጋዴ ደብተር በስልክ",
    codeLabel: "የጓደኛ ኮድ",
    rule: "በዚህ ኮድ ሲመዘገቡ ለሁለታችሁም አንድ ነፃ ወር።",
    ask: "ማሳያ ለማየት፦",
    demo: (bot) => `በቴሌግራም @${bot} ላይ /demo ይላኩ`,
    phone: (p) => `ይደውሉ፦ ${p}`,
  },
  om: {
    brand: "Galmee",
    tagline: "Galmee daldalaa bilbila irratti",
    codeLabel: "Koodii hiriyaa",
    rule: "Koodii kanaan yoo galmooftan, lamaan keessanuu ji'a tokko bilisaan.",
    ask: "Agarsiisa ilaaluuf:",
    demo: (bot) => `Telegram irratti @${bot} tti /demo ergaa`,
    phone: (p) => `Bilbilaa: ${p}`,
  },
  en: {
    brand: "Galmee",
    tagline: "The business book on your phone",
    codeLabel: "Friend code",
    rule: "Sign up with this code and you both get a free month.",
    ask: "To see a demo:",
    demo: (bot) => `send /demo to @${bot} on Telegram`,
    phone: (p) => `call ${p}`,
  },
};

const BOT = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;
const PHONE = /^\+?[0-9][0-9 ]{7,18}[0-9]$/;

/** The card's content, or null when the code is missing or not a valid referral code. */
export function referralCardModel(input: ReferralCardInput): ReferralCardModel | null {
  const code = input.code ? normalizeReferralCode(input.code) : null;
  if (!code) return null;
  const lang: ReferralLang = input.lang === "am" || input.lang === "om" ? input.lang : "en";
  const w = WORDS[lang];
  const bot = input.botUsername && BOT.test(input.botUsername) ? input.botUsername : null;
  const phone = input.phone && PHONE.test(input.phone.trim()) ? input.phone.trim().replace(/\s+/g, " ") : null;
  return {
    lang,
    brand: w.brand,
    tagline: w.tagline,
    codeLabel: w.codeLabel,
    code,
    rule: w.rule,
    ask: bot || phone ? w.ask : null,
    // The bot reads `demo_<trade>` and stores the trade with the request (galmee-bot demo.ts).
    demoLink: bot ? `https://t.me/${bot}?start=demo_${input.trade}` : null,
    demoText: bot ? w.demo(bot) : null,
    phoneLine: phone ? w.phone(phone) : null,
  };
}
