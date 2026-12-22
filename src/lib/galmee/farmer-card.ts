/**
 * The farmer card a coffee collector prints at season start: the farmer's identity at the scale, not a payment
 * instrument. It carries the collector's name, the farmer's name and kebele, the farmer number in large type
 * (F-0042, the fallback the clerk types when the camera fails), the season, and a QR of the farmer's opaque card
 * code. No balances, no prices: the card gets shown around the village. The QR holds the bare code (no link), so
 * a phone camera outside the app reads nothing useful. One layout, two sizes: an 80 mm thermal strip or an A6
 * page for laminating (`src/components/galmee/farmer-card.tsx`).
 */

export type FarmerCardLang = "am" | "om" | "en";
export type FarmerCardFormat = "80" | "a6";

/** The card code the server issues: 24 lowercase hex characters (cf_issue_card / cf_prepare_cards). */
export const CARD_CODE = /^[0-9a-f]{24}$/;

export type FarmerCardInput = {
  lang: string;
  /** The collector (business) name printed at the top. */
  collector: string;
  name: string;
  kebele?: string | null;
  /** The farmer's number in the business (farmer_no). */
  farmerNo: number;
  code: string | null | undefined;
  /** Ethiopian year of the season the card was printed for; left out when absent. */
  seasonYear?: number | null;
};

export type FarmerCardModel = {
  lang: FarmerCardLang;
  collector: string;
  title: string;
  name: string;
  kebeleLine: string | null;
  numberLabel: string;
  number: string;
  seasonLine: string | null;
  code: string;
  qrLabel: string;
  hint: string;
  brand: string;
};

const WORDS: Record<FarmerCardLang, { title: string; kebele: (k: string) => string; number: string; season: (y: number) => string; qr: (n: string) => string; hint: string; brand: string }> = {
  am: {
    title: "የአርሶ አደር ካርድ",
    kebele: (k) => `ቀበሌ፦ ${k}`,
    number: "የአርሶ አደር ቁጥር",
    season: (y) => `የ${y} ዓ.ም. ምርት ዘመን`,
    qr: (n) => `የካርድ QR ኮድ፣ ${n}`,
    hint: "ይህን ካርድ ሚዛኑ ላይ ያሳዩ።",
    brand: "ገልሜ",
  },
  om: {
    title: "Kaardii qonnaan bulaa",
    kebele: (k) => `Gandaa: ${k}`,
    number: "Lakkoofsa qonnaan bulaa",
    season: (y) => `Bara oomishaa ${y} ALI`,
    qr: (n) => `Koodii QR kaardii, ${n}`,
    hint: "Kaardii kana madaalii irratti agarsiisi.",
    brand: "Galmee",
  },
  en: {
    title: "Farmer card",
    kebele: (k) => `Kebele: ${k}`,
    number: "Farmer number",
    season: (y) => `Season ${y} E.C.`,
    qr: (n) => `Card QR code, ${n}`,
    hint: "Show this card at the scale.",
    brand: "Galmee",
  },
};

/** "F-0042": the farmer number as printed and typed (at least four digits). */
export function farmerCardNumber(farmerNo: number): string | null {
  if (!Number.isInteger(farmerNo) || farmerNo <= 0 || farmerNo > 9_999_999) return null;
  return `F-${String(farmerNo).padStart(4, "0")}`;
}

/** Reads a typed farmer number back: "F-0042", "f42", "42" → 42; anything else → null. */
export function parseFarmerCardNumber(text: string): number | null {
  const m = /^\s*(?:f\s*-?\s*)?0*(\d{1,7})\s*$/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

const clip = (s: string | null | undefined, max: number) => {
  const v = (s ?? "").replace(/\s+/g, " ").trim();
  return v.length > max ? `${v.slice(0, max - 1)}…` : v;
};

/** The card's text, or null when the farmer has no valid card code or number yet (nothing half-made is printed). */
export function farmerCardModel(input: FarmerCardInput): FarmerCardModel | null {
  const code = (input.code ?? "").trim();
  const number = farmerCardNumber(input.farmerNo);
  const name = clip(input.name, 60);
  if (!CARD_CODE.test(code) || !number || !name) return null;
  const lang: FarmerCardLang = input.lang === "am" || input.lang === "om" ? input.lang : "en";
  const w = WORDS[lang];
  const kebele = clip(input.kebele, 40);
  const year = input.seasonYear;
  return {
    lang,
    collector: clip(input.collector, 60),
    title: w.title,
    name,
    kebeleLine: kebele ? w.kebele(kebele) : null,
    numberLabel: w.number,
    number,
    seasonLine: Number.isInteger(year) && year! > 1900 && year! < 2200 ? w.season(year!) : null,
    code,
    qrLabel: w.qr(number),
    hint: w.hint,
    brand: w.brand,
  };
}
