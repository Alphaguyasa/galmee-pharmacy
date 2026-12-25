import { describe, expect, it } from "vitest";
import { phoneForms, phoneSearch } from "./phone";

describe("phones written two ways", () => {
  it("gives both ways of writing one number", () => {
    expect(phoneForms("0911 234 567")).toEqual(["0911234567", "+251911234567"]);
    expect(phoneForms("+251911234567")).toEqual(["0911234567", "+251911234567"]);
    expect(phoneForms("12")).toEqual(["12"]);
  });
  it("searches by the part both ways share", () => {
    expect(phoneSearch("0911 23")).toBe("91123");
    expect(phoneSearch("+25191123")).toBe("91123");
    expect(phoneSearch("91123")).toBe("91123");
    expect(phoneSearch("Abebe")).toBeNull();
    expect(phoneSearch("+251")).toBeNull();
  });
});
