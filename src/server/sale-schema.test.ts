import { describe, expect, it } from "vitest";
import { saleSchema } from "./validation";

const id = "00000000-0000-4000-8000-000000000001";
const sale = (over: object) => saleSchema.safeParse({ lines: [{ itemId: id, qty: 1 }], payment: "credit", customerId: id, clientRef: id, ...over }).success;

describe("a sale from the till", () => {
  it("takes a part paid now on credit, in birr and santim", () => {
    for (const amount of [60, 0.07, 1.15, 1250.5, 19999.99]) expect(sale({ paidNow: { amount, method: "cash" } }), String(amount)).toBe(true);
  });
  it("refuses it on a paid sale, and amounts or methods that make no sense", () => {
    expect(sale({ payment: "cash", paidNow: { amount: 5, method: "cash" } })).toBe(false);
    for (const amount of [0, -1, 1.005, Number.NaN]) expect(sale({ paidNow: { amount, method: "cash" } }), String(amount)).toBe(false);
    expect(sale({ paidNow: { amount: 5, method: "credit" } })).toBe(false);
  });
});
