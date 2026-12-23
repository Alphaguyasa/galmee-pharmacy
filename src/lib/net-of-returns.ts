/**
 * What a sale line still counts for once part of it was brought back. A medicine that came back was not used, so it
 * must not make the buy list, the feast history, the refill pattern or the run-out day think it was.
 */
export function keptQty(line: { qty: number | null; ph_sale_return_lines?: { qty: number | null }[] | null }): number {
  const back = (line.ph_sale_return_lines ?? []).reduce((s, r) => s + Number(r.qty ?? 0), 0);
  return Math.max(0, Number(line.qty ?? 0) - back);
}

/** Takes what was brought back off the day it was sold. Days that end at nothing are dropped. */
export function takeReturnsOff(
  sold: Map<string, Map<string, number>>,
  returns: readonly { itemId: string; soldDay: string; qty: number }[],
): Map<string, Map<string, number>> {
  const out = new Map([...sold].map(([item, days]) => [item, new Map(days)]));
  for (const r of returns) {
    const days = out.get(r.itemId);
    const had = days?.get(r.soldDay);
    if (!days || had === undefined) continue;
    if (had - r.qty > 0) days.set(r.soldDay, had - r.qty);
    else days.delete(r.soldDay);
  }
  return out;
}
