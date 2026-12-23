import { keptQty } from "@/lib/net-of-returns";

/**
 * Following one batch: how much is still on the shelf, how much was sold and who has it. For the day a batch is
 * recalled, or a customer asks about a box.
 */
export type RecallSale = {
  id: string;
  at: string;
  receiptNo: string | null;
  customer: { id: string; name: string; phone: string | null } | null;
  /** This sale's lines of the batches' medicines, with what came back of each. */
  lines: { itemId: string; qty: number; patient: string | null; ph_sale_return_lines?: { qty: number }[] | null }[];
};
export type RecallMove = { itemId: string; saleId: string; qty: number };

export type RecallBuyer = {
  key: string;
  customer: RecallSale["customer"];
  /** Name on the dose label, for a sale without a customer. */
  patient: string | null;
  qty: number;
  sales: { id: string; at: string; receiptNo: string | null; qty: number }[];
};

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Who still has some of it. A sale may have taken the medicine from more than one batch, and a return does not say
 * which box came back, so a buyer counts for the most of this batch he can still have.
 * Customers first (they can be called), then sales without a name; within each the newest sale first.
 */
export function recallBuyers(moves: readonly RecallMove[], sales: readonly RecallSale[]): { sold: number; withBuyers: number; buyers: RecallBuyer[] } {
  const bySale = new Map(sales.map((s) => [s.id, s]));
  const taken = new Map<string, RecallMove>();
  for (const m of moves) {
    const key = `${m.saleId}|${m.itemId}`;
    taken.set(key, { ...m, qty: (taken.get(key)?.qty ?? 0) + m.qty });
  }
  const buyers = new Map<string, RecallBuyer>();
  let sold = 0;
  let withBuyers = 0;
  for (const m of taken.values()) {
    sold += m.qty;
    const sale = bySale.get(m.saleId);
    const lines = sale?.lines.filter((l) => l.itemId === m.itemId) ?? [];
    const kept = lines.length > 0 ? lines.reduce((s, l) => s + keptQty(l), 0) : m.qty;
    const qty = round(Math.min(m.qty, kept));
    if (!(qty > 0)) continue;
    withBuyers += qty;
    const key = sale?.customer ? `c:${sale.customer.id}` : `s:${m.saleId}`;
    const buyer = buyers.get(key) ?? { key, customer: sale?.customer ?? null, patient: null, qty: 0, sales: [] };
    buyer.qty = round(buyer.qty + qty);
    buyer.patient ??= lines.find((l) => l.patient)?.patient ?? null;
    const same = buyer.sales.find((s) => s.id === m.saleId);
    if (same) same.qty = round(same.qty + qty);
    else buyer.sales.push({ id: m.saleId, at: sale?.at ?? "", receiptNo: sale?.receiptNo ?? null, qty });
    buyers.set(key, buyer);
  }
  const list = [...buyers.values()];
  for (const b of list) b.sales.sort((x, y) => y.at.localeCompare(x.at));
  list.sort((x, y) => Number(y.customer !== null) - Number(x.customer !== null) || y.sales[0].at.localeCompare(x.sales[0].at));
  return { sold: round(sold), withBuyers: round(withBuyers), buyers: list };
}

/** What was typed as a batch number, or null when it is too short to look for. */
export function readBatchNo(value: unknown): string | null {
  const s = typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 60) : "";
  return s.length >= 2 ? s : null;
}

/** The typed text as an `ilike` pattern: found anywhere in the batch number, its own % and _ taken as they are. */
export const batchPattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
