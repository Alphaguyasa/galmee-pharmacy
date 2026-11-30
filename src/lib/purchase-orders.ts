/**
 * Purchase orders: what was ordered from a supplier, what has arrived, and the check of
 * one "receive" form before it goes to the server. Pure, so it is tested without a database.
 */

export type OrderStatus = "ordered" | "partial" | "received" | "cancelled";

export type OrderLineFigures = { qty: number; receivedQty: number; unitCost: number };

export type OrderTotals = {
  lineCount: number;
  /** Lines that still wait for at least one unit. */
  openLines: number;
  orderedValue: number;
  receivedValue: number;
  /** Money still to arrive: (qty - received) x unit cost. */
  outstandingValue: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function remainingQty(line: Pick<OrderLineFigures, "qty" | "receivedQty">): number {
  return Math.max(0, round3(line.qty - line.receivedQty));
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}

export function orderTotals(lines: OrderLineFigures[]): OrderTotals {
  let orderedValue = 0;
  let receivedValue = 0;
  let openLines = 0;
  for (const line of lines) {
    orderedValue += line.qty * line.unitCost;
    receivedValue += line.receivedQty * line.unitCost;
    if (remainingQty(line) > 0) openLines += 1;
  }
  return {
    lineCount: lines.length,
    openLines,
    orderedValue: round2(orderedValue),
    receivedValue: round2(receivedValue),
    outstandingValue: round2(orderedValue - receivedValue),
  };
}

/** Orders still waiting for goods come first (oldest first, so nothing is forgotten), then the rest, newest first. */
export function sortOrders<T extends { status: OrderStatus; createdAt: string }>(orders: T[]): T[] {
  const open = (s: OrderStatus) => s === "ordered" || s === "partial";
  return [...orders].sort((a, b) => {
    if (open(a.status) !== open(b.status)) return open(a.status) ? -1 : 1;
    return open(a.status) ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt);
  });
}

/** One line of the receive form as typed (strings straight from the inputs). */
export type ReceiveDraft = {
  lineId: string;
  remaining: number;
  tracksExpiry: boolean;
  qty: string;
  unitCost: string;
  batchNo: string;
  expiryDate: string;
};

export type ReceiveLine = {
  lineId: string;
  qty: number;
  unitCost: number;
  batchNo?: string;
  expiryDate?: string;
};

export type ReceiveLineError = "qty" | "overReceipt" | "cost" | "expiryRequired" | "expired";

export type ReceiveCheck =
  | { ok: true; lines: ReceiveLine[] }
  | { ok: false; error: "nothing" }
  | { ok: false; error: ReceiveLineError; lineId: string };

function toNumber(value: string): number {
  const trimmed = value.trim().replace(",", ".");
  return trimmed === "" ? Number.NaN : Number(trimmed);
}

/**
 * Turns the typed form into the lines sent to the server. A blank or 0 quantity means
 * "nothing of this line arrived today" and the line is left out. `today` is YYYY-MM-DD.
 */
export function checkReceiveDrafts(drafts: ReceiveDraft[], today: string): ReceiveCheck {
  const lines: ReceiveLine[] = [];
  for (const draft of drafts) {
    if (draft.remaining <= 0) continue;
    const qtyText = draft.qty.trim();
    if (qtyText === "") continue;
    const qty = toNumber(qtyText);
    if (!Number.isFinite(qty) || qty < 0) return { ok: false, error: "qty", lineId: draft.lineId };
    if (qty === 0) continue;
    if (qty > draft.remaining) return { ok: false, error: "overReceipt", lineId: draft.lineId };
    const unitCost = toNumber(draft.unitCost);
    if (!Number.isFinite(unitCost) || unitCost < 0) return { ok: false, error: "cost", lineId: draft.lineId };
    const expiryDate = draft.expiryDate.trim();
    if (draft.tracksExpiry && !expiryDate) return { ok: false, error: "expiryRequired", lineId: draft.lineId };
    if (expiryDate && expiryDate <= today) return { ok: false, error: "expired", lineId: draft.lineId };
    const batchNo = draft.batchNo.trim();
    lines.push({
      lineId: draft.lineId,
      qty,
      unitCost,
      ...(batchNo ? { batchNo } : {}),
      ...(expiryDate ? { expiryDate } : {}),
    });
  }
  return lines.length > 0 ? { ok: true, lines } : { ok: false, error: "nothing" };
}
