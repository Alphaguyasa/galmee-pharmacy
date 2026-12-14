import { describe, expect, it } from "vitest";
import { isRecentAuth, lastAuthAt, reauthStrings, REAUTH_WINDOW_SECONDS } from "./reauth";

const now = 1_800_000_000;

describe("lastAuthAt", () => {
  it("takes the newest timestamp of the amr entries", () => {
    expect(lastAuthAt({ amr: [{ method: "password", timestamp: now - 3600 }, { method: "otp", timestamp: now - 60 }] })).toBe(now - 60);
  });
  it("no claim, the short string form, or junk gives null", () => {
    expect(lastAuthAt(null)).toBeNull();
    expect(lastAuthAt({})).toBeNull();
    expect(lastAuthAt({ amr: ["password"] })).toBeNull();
    expect(lastAuthAt({ amr: [{ method: "password", timestamp: "x" }, null] })).toBeNull();
  });
});

describe("isRecentAuth", () => {
  it("a fresh sign-in is recent; one 15 minutes and 1 second old is not", () => {
    expect(isRecentAuth({ amr: [{ method: "password", timestamp: now - 30 }] }, now)).toBe(true);
    expect(isRecentAuth({ amr: [{ method: "password", timestamp: now - REAUTH_WINDOW_SECONDS }] }, now)).toBe(true);
    expect(isRecentAuth({ amr: [{ method: "password", timestamp: now - REAUTH_WINDOW_SECONDS - 1 }] }, now)).toBe(false);
  });
  it("fails closed without a timestamp, and refuses a time far in the future", () => {
    expect(isRecentAuth({ amr: ["password"] }, now)).toBe(false);
    expect(isRecentAuth({ amr: [{ method: "password", timestamp: now + 3600 }] }, now)).toBe(false);
    expect(isRecentAuth({ amr: [{ method: "password", timestamp: now + 60 }] }, now)).toBe(true);
  });
});

describe("reauthStrings", () => {
  it("has every string in every language, English for anything else", () => {
    const keys = Object.keys(reauthStrings("en"));
    for (const l of ["am", "om"]) expect(Object.keys(reauthStrings(l))).toEqual(keys);
    expect(reauthStrings("fr")).toBe(reauthStrings("en"));
    for (const l of ["en", "am", "om"]) for (const v of Object.values(reauthStrings(l))) expect(v.length).toBeGreaterThan(0);
  });
});
