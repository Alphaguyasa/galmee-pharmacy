import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checklistProblems, pendingFeatures, trustSections } from "@/lib/galmee/trust";
import { TRUST_CHECKLIST } from "./trust-claims";

const root = fileURLToPath(new URL("../../", import.meta.url));

describe("trust page claims checklist", () => {
  it("names evidence for every live claim", () => {
    expect(checklistProblems(TRUST_CHECKLIST)).toEqual([]);
  });

  it("points only at repo files that exist", () => {
    const paths = Object.values(TRUST_CHECKLIST)
      .filter((c) => c.live)
      .flatMap((c) => c.evidence.split(/\s+/))
      .filter((p) => /^(src|supabase)\//.test(p));
    expect(paths.length).toBeGreaterThan(5);
    for (const p of paths) expect(existsSync(root + p), p).toBe(true);
  });

  it("does not claim what has not shipped here", () => {
    expect(pendingFeatures(TRUST_CHECKLIST)).toEqual(
      expect.arrayContaining(["nightly_backups", "restore_drills", "sign_out_everywhere", "monday_numbers"]),
    );
    const text = trustSections("en", TRUST_CHECKLIST)
      .flatMap((s) => s.answer)
      .join(" ");
    expect(text).not.toMatch(/every night|sign the lost phone out|every monday|cannot be deleted/i);
    expect(trustSections("en", TRUST_CHECKLIST).map((s) => s.id)).not.toContain("backup");
  });
});
