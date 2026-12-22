import { describe, expect, it } from "vitest";
import { openQty, returnErrorCode, returnTotals, splitReturn, type DayReturnRow } from "./sale-return";

describe("openQty", () => {
  it("is what was sold minus what came back", () => {
    expect(openQty({ qty: 10, returned: 4 })).toBe(6);
    expect(openQty({ qty: 0.3, returned: 0.1 })).toBe(0.2);
    expect(openQty({ qty: 2, returned: 2 })).toBe(0);
  });
});

describe("splitReturn", () => {
  const picks = [{ qty: 5, price: 10 }];
  it("gives a paid sale back in money", () => {
    expect(splitReturn({ picks, onCredit: 0, alreadyOffDebt: 0, balance: 400 })).toEqual({ total: 50, offDebt: 0, moneyBack: 50 });
  });
  it("takes a credit sale off the debt", () => {
    expect(splitReturn({ picks, onCredit: 100, alreadyOffDebt: 0, balance: 100 })).toEqual({ total: 50, offDebt: 50, moneyBack: 0 });
  });
  it("gives back in money only what the customer has already paid", () => {
    expect(splitReturn({ picks, onCredit: 100, alreadyOffDebt: 0, balance: 30 })).toEqual({ total: 50, offDebt: 30, moneyBack: 20 });
  });
  it("never takes one sale off the debt of another", () => {
    expect(splitReturn({ picks, onCredit: 100, alreadyOffDebt: 80, balance: 900 })).toEqual({ total: 50, offDebt: 20, moneyBack: 30 });
  });
  it("does not turn a customer's credit balance into a debt", () => {
    expect(splitReturn({ picks, onCredit: 100, alreadyOffDebt: 0, balance: -10 })).toEqual({ total: 50, offDebt: 0, moneyBack: 50 });
  });
});

describe("returnTotals", () => {
  it("adds up the day, cash apart", () => {
    const row = (over: Partial<DayReturnRow>): DayReturnRow => ({ day: "2026-12-22", method: "cash", staffName: "A", count: 1, returned: 10.1, offDebt: 0, moneyBack: 10.1, ...over });
    expect(returnTotals([row({}), row({ method: "telebirr", moneyBack: 5, returned: 5 }), row({ method: null, moneyBack: 0, offDebt: 7, returned: 7 })])).toEqual({
      count: 3, returned: 22.1, offDebt: 7, moneyBack: 15.1, cashBack: 10.1,
    });
  });
});

describe("returnErrorCode", () => {
  it("knows the database's refusals", () => {
    expect(returnErrorCode("more_than_sold")).toBe("moreThanSold");
    expect(returnErrorCode("something else")).toBe("generic");
    expect(returnErrorCode(undefined)).toBe("generic");
  });
});
