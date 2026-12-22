/**
 * The data API answers at most 1000 rows per request, whatever `.limit()` asks for, and says nothing
 * about the rest. Reads that can go past that must ask page by page.
 */
export const PAGE_ROWS = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/**
 * Reads up to `cap` rows. `page(from, to)` must put the query in a fixed order ending in a unique
 * column, else pages can repeat or skip rows. `capped` is true when more rows were left unread.
 */
export async function readPages<T>(page: (from: number, to: number) => Page<T>, cap: number): Promise<{ rows: T[]; capped: boolean }> {
  const rows: T[] = [];
  // One row past the cap is asked for, so "exactly at the cap" is not mistaken for "more left".
  while (rows.length <= cap) {
    const from = rows.length;
    const to = Math.min(from + PAGE_ROWS, cap + 1) - 1;
    const { data, error } = await page(from, to);
    if (error) throw new Error(error.message);
    const got = data ?? [];
    rows.push(...got);
    if (got.length < to - from + 1) return { rows, capped: false };
  }
  return { rows: rows.slice(0, cap), capped: true };
}

/** Splits a long id list, because ids travel in the address and very long addresses are refused. */
export function chunks<T>(list: readonly T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
