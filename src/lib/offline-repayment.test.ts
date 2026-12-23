import { describe, expect, it, vi } from "vitest";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { parseAmount, repaymentCode, sendRepaymentOrQueue, waitingRepaid } from "./offline-repayment";

const input = { customerId: "c1", amount: 200, method: "cash", reference: " ", clientRef: "r1" };

describe("a payment on credit", () => {
  it("reads what is typed", () => {
    expect(parseAmount("200")).toBe(200);
    expect(parseAmount("1,250.50")).toBe(1250.5);
    expect(parseAmount("1,250")).toBe(1250);
    expect(parseAmount("47,5")).toBe(47.5);
    for (const bad of ["", "0", "-3", "1.234", "abc", "99999999"]) expect(parseAmount(bad), bad).toBeNull();
  });

  it("goes out under one reference, now or later", async () => {
    const callOrQueue = vi.fn().mockResolvedValueOnce({ status: "ok", client_ref: "r1", data: "p" }).mockResolvedValueOnce({ status: "queued", client_ref: "r1" });
    expect(await sendRepaymentOrQueue({ callOrQueue }, input)).toEqual({ ok: true });
    expect(await sendRepaymentOrQueue({ callOrQueue }, input)).toBe("queued");
    expect(callOrQueue).toHaveBeenLastCalledWith("ph_record_repayment", { p_customer: "c1", p_amount: 200, p_method: "cash", p_reference: null, p_client_ref: "r1" });
  });

  it("says why it was refused", async () => {
    const refuse = (message: string) => ({ callOrQueue: vi.fn().mockResolvedValue({ status: "rejected", client_ref: "r1", error: { message } }) });
    expect(await sendRepaymentOrQueue(refuse("over_balance"), input)).toEqual({ ok: false, code: "overBalance" });
    expect(repaymentCode("customer_not_found")).toBe("notFound");
    expect(repaymentCode("locked")).toBe("locked");
    expect(repaymentCode("deadlock")).toBe("generic");
    const closed = { callOrQueue: vi.fn().mockRejectedValue(new QueueClosedError()) };
    expect(await sendRepaymentOrQueue(closed, input)).toEqual({ ok: false, code: "locked" });
  });

  it("adds up what one customer has waiting here", () => {
    const e = (customer: string, amount: number, state: "pending" | "dead" = "pending", rpc = "ph_record_repayment") => ({ state, rpc, args: { p_customer: customer, p_amount: amount } });
    expect(waitingRepaid([e("c1", 0.1), e("c1", 0.2), e("c2", 50), e("c1", 9, "dead"), e("c1", 9, "pending", "ph_record_sale")], "c1")).toBe(0.3);
  });
});
