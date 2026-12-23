import { describe, expect, it } from "vitest";
import { batchPattern, readBatchNo, recallBuyers, type RecallSale } from "./batch-recall";

const abebe = { id: "c1", name: "Abebe", phone: "0911000001" };
const sale = (id: string, at: string, qty: number, extra: Partial<RecallSale> = {}, back = 0): RecallSale => ({
  id, at, receiptNo: `R-${id}`, customer: null, lines: [{ itemId: "i1", qty, patient: null, ph_sale_return_lines: back ? [{ qty: back }] : [] }], ...extra,
});

describe("recallBuyers", () => {
  it("adds a customer's sales together, newest first, and puts customers before sales without a name", () => {
    const r = recallBuyers(
      [{ itemId: "i1", saleId: "a", qty: 2 }, { itemId: "i1", saleId: "b", qty: 3 }, { itemId: "i1", saleId: "w", qty: 1 }],
      [sale("a", "2026-12-01", 2, { customer: abebe }), sale("b", "2026-12-10", 3, { customer: abebe }), sale("w", "2026-12-20", 1)],
    );
    expect(r).toMatchObject({ sold: 6, withBuyers: 6 });
    expect(r.buyers.map((b) => [b.customer?.name ?? null, b.qty, b.sales.map((s) => s.id)])).toEqual([["Abebe", 5, ["b", "a"]], [null, 1, ["w"]]]);
  });
  it("leaves out what was brought back, completely or in part", () => {
    const r = recallBuyers(
      [{ itemId: "i1", saleId: "a", qty: 4 }, { itemId: "i1", saleId: "b", qty: 5 }],
      [sale("a", "2026-12-01", 4, {}, 4), sale("b", "2026-12-02", 5, {}, 2)],
    );
    expect(r.sold).toBe(9);
    expect(r.withBuyers).toBe(3);
    expect(r.buyers.map((b) => b.sales[0].id)).toEqual(["b"]);
  });
  it("counts the most a buyer can still have when the sale took from two batches", () => {
    // 10 sold: 6 from this batch, 4 from another; 3 came back, nobody knows of which. He may still have all 6.
    const r = recallBuyers([{ itemId: "i1", saleId: "a", qty: 6 }], [sale("a", "2026-12-01", 10, {}, 3)]);
    expect(r.buyers[0].qty).toBe(6);
  });
  it("shows the name on the dose label when there is no customer", () => {
    const s = sale("a", "2026-12-01", 1);
    s.lines[0].patient = "Hana";
    expect(recallBuyers([{ itemId: "i1", saleId: "a", qty: 1 }], [s]).buyers[0].patient).toBe("Hana");
  });
  it("still counts a sale that could not be read, and copes with nothing", () => {
    expect(recallBuyers([{ itemId: "i1", saleId: "gone", qty: 2 }], []).buyers).toHaveLength(1);
    expect(recallBuyers([], [])).toEqual({ sold: 0, withBuyers: 0, buyers: [] });
  });
});

describe("the batch number that was typed", () => {
  it("wants two signs and tidies spaces", () => {
    expect(readBatchNo("  AB  12 ")).toBe("AB 12");
    expect(readBatchNo("A")).toBeNull();
    expect(readBatchNo(["AB"])).toBeNull();
  });
  it("takes % and _ as they are", () => {
    expect(batchPattern("A_1%")).toBe("%A\\_1\\%%");
  });
});
