import { describe, expect, it } from "vitest";
import { sameName } from "./same-name";

describe("sameName", () => {
  it("does not mind capitals and spaces", () => {
    expect(sameName("Chaltu  Abebe ", "chaltu abebe")).toBe(true);
    expect(sameName("ጫልቱ አበበ", " ጫልቱ  አበበ")).toBe(true);
  });
  it("tells two people of one family apart", () => {
    expect(sameName("Chaltu Abebe", "Lelise Abebe")).toBe(false);
  });
});
