import { typedNumber } from "@/lib/galmee/typed-number";

/**
 * Pure rules for the medicine page: what one unit earns, what a stock movement was,
 * which price changes the change log holds, and which corrections of a batch are allowed.
 */

const cents = (n: number) => Math.round(n * 100);

/** Below this share of the cost, a price is called thin: small losses and discounts eat it. */
export const THIN_PERCENT = 10;

export type Margin = { earned: number; percent: number | null; state: "loss" | "thin" | "ok" };

/** What one unit earns at this price. `null` when the cost is not known (0). */
export function margin(price: number, cost: number): Margin | null {
  if (!Number.isFinite(price) || !Number.isFinite(cost) || price < 0 || cost <= 0) return null;
  const earned = cents(price) - cents(cost);
  const percent = Math.round((earned / cents(cost)) * 100);
  const state = earned < 0 ? "loss" : earned * 100 < cents(cost) * THIN_PERCENT ? "thin" : "ok";
  return { earned: earned / 100, percent, state };
}

/** Why somebody changes the count of a batch. Stored as the movement's reason. */
export const ADJUST_REASONS = ["count", "damaged", "lost", "returned"] as const;
export type AdjustReason = (typeof ADJUST_REASONS)[number];

/** A count can go either way; the other reasons only ever take stock away. */
export function adjustProblem(input: { from: number; to: number; reason: AdjustReason }): "same" | "onlyLess" | null {
  if (input.to === input.from) return "same";
  if (input.reason !== "count" && input.to > input.from) return "onlyLess";
  return null;
}

/** Typed quantity ("12", "7,5") as a number with at most 3 decimals, or null. */
export function parseQty(text: string): number | null {
  const n = typedNumber(text, 3);
  return n !== null && n < 10_000_000 ? n : null;
}

export type MovementKind = "received" | "sold" | "broughtBack" | "expired" | AdjustReason | "other";

/** Sales are stored as a positive "out"; corrections carry their own sign. Returns the signed change. */
export function describeMovement(m: { type: string; qty: number; reason: string | null }): { kind: MovementKind; change: number } {
  if (m.type === "in" && m.reason === "return") return { kind: "broughtBack", change: m.qty };
  if (m.type === "in") return { kind: "received", change: m.qty };
  if (m.type === "out") return { kind: m.reason === "sale" || m.reason === null ? "sold" : "other", change: -Math.abs(m.qty) };
  if (m.reason === "expired") return { kind: "expired", change: m.qty };
  const known = ADJUST_REASONS.find((r) => r === m.reason);
  return { kind: known ?? "other", change: m.qty };
}

export type PriceChange = { at: string; userId: string | null; from: number; to: number };

function priceIn(row: unknown): number | null {
  if (!row || typeof row !== "object" || !("price" in row)) return null;
  const raw = (row as { price: unknown }).price;
  if (raw === null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Picks the selling-price changes out of the change log (newest first stays newest first). */
export function priceChanges(rows: { created_at: string; user_id: string | null; before: unknown; after: unknown }[]): PriceChange[] {
  const out: PriceChange[] = [];
  for (const r of rows) {
    const from = priceIn(r.before);
    const to = priceIn(r.after);
    if (from === null || to === null || cents(from) === cents(to)) continue;
    out.push({ at: r.created_at, userId: r.user_id, from, to });
  }
  return out;
}
