/** Units a medicine can be sold by. Each has a word in messages `stock.units`. */
export const ITEM_UNITS = [
  "strip", "bottle", "sachet", "tube", "tablet", "pack", "piece", "pair", "roll", "bag", "cycle", "inhaler",
] as const;
export type ItemUnit = (typeof ITEM_UNITS)[number];
