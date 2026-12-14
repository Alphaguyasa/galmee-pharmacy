import { describe, expect, it } from "vitest";
import { cleanReason, keyState, signingKeyStrings, sortSigningKeys, type SigningKeyRow } from "./signing-keys";

const k = (key_id: string, status: SigningKeyRow["status"], created_at: string, rotate: string | null = null): SigningKeyRow => ({
  key_id, status, created_at, retired_at: null, revoked_at: null, revoked_reason: null, rotate_requested_at: rotate,
});

describe("signing keys", () => {
  it("sorts active, then replaced, then revoked, newest first", () => {
    const rows = [k("r1", "revoked", "2026-11-01"), k("o1", "retired", "2026-10-01"), k("o2", "retired", "2026-11-20"), k("a", "active", "2026-12-01")];
    expect(sortSigningKeys(rows).map((r) => r.key_id)).toEqual(["a", "o2", "o1", "r1"]);
  });
  it("state: none, active, replacing", () => {
    expect(keyState([])).toBe("none");
    expect(keyState([k("r", "revoked", "2026-11-01")])).toBe("none");
    expect(keyState([k("a", "active", "2026-12-01")])).toBe("active");
    expect(keyState([k("a", "active", "2026-12-01", "2026-12-14T00:00:00Z")])).toBe("replacing");
  });
  it("reason is trimmed, single-spaced and at most 200 characters", () => {
    expect(cleanReason("  phone   stolen \n at the market ")).toBe("phone stolen at the market");
    expect(cleanReason("x".repeat(300))).toHaveLength(200);
  });
  it("strings exist in all three languages", () => {
    const keys = Object.keys(signingKeyStrings("en"));
    for (const l of ["am", "om"]) expect(Object.keys(signingKeyStrings(l))).toEqual(keys);
    expect(signingKeyStrings("am").revokeConfirm("K1")).toContain("K1");
  });
});
