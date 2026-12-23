/**
 * A payment on a customer's credit, taken with or without a network. Without one it waits on this phone behind the
 * sales already waiting, in the order things happened, under one reference, so it is never counted twice.
 */
import type { QueueEntry } from "@/lib/galmee/offline-queue";
import { QueueClosedError, type SyncEngine } from "@/lib/galmee/offline-sync";

export type RepaymentInput = { customerId: string; amount: number; method: string; reference?: string; clientRef: string };
export type RepaymentCode = "overBalance" | "notFound" | "locked" | "generic";
export type RepaymentOutcome = { ok: true } | { ok: false; code: RepaymentCode } | "queued";

/** "200", "1,250.50" and "47,5" as typed; null when it is no amount above zero. */
export function parseAmount(text: string): number | null {
  const s = text.replace(/\s/g, "");
  const plain = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(plain)) return null;
  const n = Number(plain);
  return n > 0 && n <= 10_000_000 ? n : null;
}

export function repaymentCode(message: string | null | undefined): RepaymentCode {
  if (message === "over_balance") return "overBalance";
  if (message === "customer_not_found") return "notFound";
  if (message === "locked" || message === "paused") return "locked";
  return "generic";
}

export async function sendRepaymentOrQueue(engine: Pick<SyncEngine, "callOrQueue">, input: RepaymentInput): Promise<RepaymentOutcome> {
  try {
    const res = await engine.callOrQueue("ph_record_repayment", {
      p_customer: input.customerId,
      p_amount: input.amount,
      p_method: input.method,
      p_reference: input.reference?.trim() || null,
      p_client_ref: input.clientRef,
    });
    if (res.status === "queued") return "queued";
    return res.status === "ok" ? { ok: true } : { ok: false, code: repaymentCode(res.error.message) };
  } catch (e) {
    return { ok: false, code: e instanceof QueueClosedError ? "locked" : "generic" };
  }
}

/** What this customer paid that still waits on this phone, in birr. */
export function waitingRepaid(entries: readonly Pick<QueueEntry, "state" | "rpc" | "args">[], customerId: string): number {
  const santim = entries
    .filter((e) => e.state === "pending" && e.rpc === "ph_record_repayment" && e.args.p_customer === customerId)
    .reduce((s, e) => s + Math.round(Number(e.args.p_amount ?? 0) * 100), 0);
  return santim / 100;
}
