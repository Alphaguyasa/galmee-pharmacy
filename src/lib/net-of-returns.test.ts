import { describe, expect, it } from "vitest";
import { keptQty, takeReturnsOff } from "./net-of-returns";

describe("keptQty", () => {
  it("is the whole line when nothing came back", () => {
    expect(keptQty({ qty: 5 })).toBe(5);
    expect(keptQty({ qty: 5, ph_sale_return_lines: [] })).toBe(5);
    expect(keptQty({ qty: 5, ph_sale_return_lines: null })).toBe(5);
  });
  it("takes off every return of the line, down to nothing and never below", () => {
    expect(keptQty({ qty: 5, ph_sale_return_lines: [{ qty: 1 }, { qty: 2 }] })).toBe(2);
    expect(keptQty({ qty: 5, ph_sale_return_lines: [{ qty: 5 }] })).toBe(0);
    expect(keptQty({ qty: 5, ph_sale_return_lines: [{ qty: 9 }] })).toBe(0);
  });
});

describe("takeReturnsOff", () => {
  const sold = () => new Map([["a", new Map([["2026-12-01", 10], ["2026-12-02", 4]])]]);
  it("takes the quantity off the day it was sold, not the day it came back", () => {
    const net = takeReturnsOff(sold(), [{ itemId: "a", soldDay: "2026-12-01", qty: 3 }]);
    expect([...net.get("a")!]).toEqual([["2026-12-01", 7], ["2026-12-02", 4]]);
  });
  it("drops a day whose sales all came back, so it is not a day with sales", () => {
    expect([...takeReturnsOff(sold(), [{ itemId: "a", soldDay: "2026-12-02", qty: 4 }]).get("a")!.keys()]).toEqual(["2026-12-01"]);
  });
  it("ignores returns of sales outside the window and of other medicines, and leaves the input alone", () => {
    const before = sold();
    const net = takeReturnsOff(before, [{ itemId: "a", soldDay: "2026-08-01", qty: 4 }, { itemId: "b", soldDay: "2026-12-01", qty: 4 }, { itemId: "a", soldDay: "2026-12-01", qty: 10 }]);
    expect([...net.get("a")!]).toEqual([["2026-12-02", 4]]);
    expect(before.get("a")!.get("2026-12-01")).toBe(10);
  });
});
