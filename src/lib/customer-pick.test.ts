import { describe, expect, it } from "vitest";
import { type Buyer, buyerLabel, findBuyers, PICK_ROWS, pickBuyers, sharedNames } from "./customer-pick";

const b = (id: string, name: string, phone: string | null = null): Buyer => ({ id, name, phone });
const people = [b("1", "Almaz  Bekele", "0911000001"), b("2", "Bekele Girma", "+251922000002"), b("3", "Chaltu Dida")];

describe("the customer of a credit sale", () => {
  it("is found by any words of the name, or by the phone however it is written", () => {
    expect(findBuyers(people, "bekele alm").map((x) => x.id)).toEqual(["1"]);
    expect(findBuyers(people, "+251 911 000").map((x) => x.id)).toEqual(["1"]);
    expect(findBuyers(people, "0922 00").map((x) => x.id)).toEqual(["2"]);
    expect(findBuyers(people, " ")).toHaveLength(3);
    expect(findBuyers(people, "nobody")).toEqual([]);
  });
  it("stays in the list when something else is typed", () => {
    expect(pickBuyers(people, "girma", "3")).toEqual({ shown: [people[2], people[1]], count: 1 });
    expect(pickBuyers(people, "girma", "2").shown).toEqual([people[1]]);
  });
  it("can be anybody in a long list", () => {
    const many = Array.from({ length: 400 }, (_, i) => b(String(i), `Customer ${i}`));
    expect(pickBuyers(many, "", "")).toMatchObject({ count: 400, shown: { length: PICK_ROWS } });
    expect(pickBuyers(many, "customer 399", "").shown.map((x) => x.id)).toEqual(["399"]);
  });
  it("is shown with the phone when two have the same name", () => {
    const two = [b("1", "Abebe Tola", "0911000001"), b("2", "abebe tola", "0911000002"), b("3", "Sara", "0911000003")];
    expect(two.map((x) => buyerLabel(x, sharedNames(two)))).toEqual(["Abebe Tola · 0911000001", "abebe tola · 0911000002", "Sara"]);
  });
});
