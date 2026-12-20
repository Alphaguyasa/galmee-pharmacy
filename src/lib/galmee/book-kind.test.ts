import { describe, expect, it } from "vitest";
import { bookKind, bookStrings, isPracticeBook, realBookSeenKey } from "./book-kind";

const now = new Date("2026-12-20T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();

describe("isPracticeBook", () => {
  it("matches only the exact demo business names", () => {
    expect(isPracticeBook("Galmee Pharmacy Demo")).toBe(true);
    expect(isPracticeBook("Galmee Driving School Demo")).toBe(true);
    expect(isPracticeBook("Abebe Pharmacy")).toBe(false);
    expect(isPracticeBook("Galmee Pharmacy Demo 2")).toBe(false);
    expect(isPracticeBook("My Galmee Pharmacy Demo")).toBe(false);
    expect(isPracticeBook("galmee pharmacy demo")).toBe(false);
  });
});

describe("bookKind", () => {
  it("is always practice for the demo business, whatever its age", () => {
    expect(bookKind("Galmee Pharmacy Demo", daysAgo(40), now)).toEqual({ kind: "practice" });
    expect(bookKind("Galmee Pharmacy Demo", null, now)).toEqual({ kind: "practice" });
  });

  it("says real book for the first 7 days, counting the days left", () => {
    expect(bookKind("Abebe Pharmacy", daysAgo(0), now)).toEqual({ kind: "real-new", daysLeft: 7 });
    expect(bookKind("Abebe Pharmacy", daysAgo(0.5), now)).toEqual({ kind: "real-new", daysLeft: 7 });
    expect(bookKind("Abebe Pharmacy", daysAgo(6.5), now)).toEqual({ kind: "real-new", daysLeft: 1 });
  });

  it("shows nothing from day 7 on", () => {
    expect(bookKind("Abebe Pharmacy", daysAgo(7), now)).toBeNull();
    expect(bookKind("Abebe Pharmacy", daysAgo(30), now)).toBeNull();
  });

  it("shows nothing rather than a wrong count when the date is missing, unreadable or in the future", () => {
    expect(bookKind("Abebe Pharmacy", null, now)).toBeNull();
    expect(bookKind("Abebe Pharmacy", "not a date", now)).toBeNull();
    expect(bookKind("Abebe Pharmacy", new Date(now.getTime() + 60_000).toISOString(), now)).toBeNull();
  });
});

describe("strings", () => {
  it("has every text in am, om and en, and falls back to am", () => {
    for (const lang of ["am", "om", "en"]) {
      const s = bookStrings(lang);
      for (const v of Object.values(s)) expect(v.length).toBeGreaterThan(0);
    }
    expect(bookStrings("fr")).toEqual(bookStrings("am"));
    expect(bookStrings("en").practice).toBe("Practice book");
  });

  it("keys the dismissal per business", () => {
    expect(realBookSeenKey("t1")).not.toEqual(realBookSeenKey("t2"));
  });
});
