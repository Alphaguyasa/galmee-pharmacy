import { describe, expect, it } from "vitest";
import { oldestOpenDebts } from "./oldest-debt";

const debt = (customer_id: string, amount: number | string, created_at: string, ref_table: string | null = "sales") => ({ customer_id, amount, created_at, type: "debt", ref_table });

describe("oldestOpenDebts", () => {
  it("does not count debts that were paid off long ago", () => {
    const ledger = [debt("a", 500, "2026-01-05T08:00:00Z"), { ...debt("a", 500, "2026-02-01T08:00:00Z"), type: "repayment", ref_table: "payments" }, debt("a", 300, "2026-12-27T08:00:00Z")];
    expect(oldestOpenDebts([{ customer_id: "a", balance: 300 }], ledger).get("a")).toBe("2026-12-27T08:00:00Z");
  });
  it("goes back as far as the balance does, a part paid debt included", () => {
    const ledger = [debt("a", 100, "2026-10-01T08:00:00Z"), debt("a", "200.50", "2026-11-01T08:00:00Z"), debt("a", 50, "2026-12-01T08:00:00Z")];
    const since = (balance: number | string) => oldestOpenDebts([{ customer_id: "a", balance }], ledger).get("a");
    expect(since(50)).toBe("2026-12-01T08:00:00Z");
    expect(since(50.01)).toBe("2026-11-01T08:00:00Z");
    expect(since("250.50")).toBe("2026-11-01T08:00:00Z");
    expect(since(350.5)).toBe("2026-10-01T08:00:00Z");
  });
  it("leaves out whoever owes nothing, and keeps customers apart", () => {
    const ledger = [debt("a", 10, "2026-10-01T08:00:00Z"), debt("b", 20, "2026-11-01T08:00:00Z")];
    expect([...oldestOpenDebts([{ customer_id: "a", balance: 0 }, { customer_id: "b", balance: 20 }, { customer_id: null, balance: 5 }], ledger)]).toEqual([["b", "2026-11-01T08:00:00Z"]]);
  });
  it("does not take a repayment that was taken back for a purchase", () => {
    const ledger = [debt("a", 100, "2026-10-01T08:00:00Z"), debt("a", 100, "2026-12-20T08:00:00Z", "repayment_voids")];
    expect(oldestOpenDebts([{ customer_id: "a", balance: 100 }], ledger).get("a")).toBe("2026-10-01T08:00:00Z");
  });
});
