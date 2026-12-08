/**
 * Shelf price labels printed on the receipt roll: which medicines get one and
 * what each label says. Display only: prices come from the stock list as the
 * till sells them.
 */
import type { Locale } from "@/i18n/config";
import { formatBirr, itemName } from "@/lib/format";

export type LabelItem = {
  itemId: string;
  names: { en: string; am: string | null; om: string | null };
  sku: string | null;
  unit: string;
  price: number;
};

export type ShelfLabel = {
  itemId: string;
  name: string;
  /** The English name under a local name, so either reader finds it; null when they are the same. */
  englishName: string | null;
  unit: string;
  price: string;
  sku: string | null;
};

export const LABEL_PAPERS = ["58", "80"] as const;
export type LabelPaper = (typeof LABEL_PAPERS)[number];

/** Only medicines with a price get a label: a label without one would mislead. */
export function splitPriced<T extends { price: number }>(items: T[]): { priced: T[]; unpriced: number } {
  const priced = items.filter((i) => Number.isFinite(i.price) && i.price > 0);
  return { priced, unpriced: items.length - priced.length };
}

function normalise(s: string) {
  return s.normalize("NFC").toLocaleLowerCase("en-US").trim();
}

/** Items whose name in any language, or code, contains the typed text. Empty text matches everything. */
export function matchLabelItems<T extends LabelItem>(items: T[], query: string): T[] {
  const q = normalise(query);
  if (q === "") return items;
  return items.filter((i) => [i.names.en, i.names.am, i.names.om, i.sku].some((v) => v != null && normalise(v).includes(q)));
}

/** The labels to print, in name order for the label language, one per picked item. */
export function shelfLabels(items: LabelItem[], picked: ReadonlySet<string>, lang: Locale): ShelfLabel[] {
  return items
    .filter((i) => picked.has(i.itemId) && i.price > 0)
    .map((i) => {
      const name = itemName(i.names, lang);
      const en = i.names.en.trim();
      return {
        itemId: i.itemId,
        name,
        englishName: lang !== "en" && en !== "" && en !== name ? en : null,
        unit: i.unit,
        price: formatBirr(i.price, lang),
        sku: i.sku?.trim() || null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, lang === "en" ? "en" : lang) || a.itemId.localeCompare(b.itemId));
}
