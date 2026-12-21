/**
 * What Enter in the till's search box does. Keyboard-wedge barcode scanners (USB or Bluetooth) type the code and
 * press Enter in one burst, and people at a laptop expect Enter to take the only match, so:
 *   - one sellable medicine whose code is exactly what was typed goes straight into the cart;
 *   - otherwise, a search with exactly one result that can be sold goes into the cart;
 *   - a code-like entry (no spaces, has a digit, 4+ characters) that matches nothing says "no medicine has this code";
 *   - anything else just shows the results, so a blocked medicine's reason stays visible.
 */
export type EnterPick<T> = { kind: "add"; item: T } | { kind: "show"; items: T[] } | { kind: "not_found" };

export function looksLikeCode(text: string): boolean {
  const t = text.trim();
  return t.length >= 4 && !/\s/.test(t) && /\d/.test(t);
}

export function pickOnEnter<T extends { sku: string | null }>(typed: string, rows: readonly T[], sellable: (item: T) => boolean): EnterPick<T> {
  const code = typed.trim().toLowerCase();
  const exact = rows.filter((r) => r.sku !== null && r.sku.trim().toLowerCase() === code);
  if (exact.length === 1 && sellable(exact[0])) return { kind: "add", item: exact[0] };
  if (exact.length > 0) return { kind: "show", items: exact };
  if (rows.length === 1 && sellable(rows[0])) return { kind: "add", item: rows[0] };
  if (rows.length === 0 && looksLikeCode(typed)) return { kind: "not_found" };
  return { kind: "show", items: [...rows] };
}
