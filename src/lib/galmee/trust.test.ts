import { describe, expect, it } from "vitest";
import {
  checklistProblems,
  pendingFeatures,
  securityTxt,
  TRUST_FEATURES,
  TRUST_SECTIONS,
  TRUST_STRINGS,
  type TrustChecklist,
  trustSections,
} from "./trust";

function checklist(live: boolean): TrustChecklist {
  return Object.fromEntries(TRUST_FEATURES.map((f) => [f, { live, evidence: live ? "test" : "" }])) as TrustChecklist;
}

describe("trust sections", () => {
  it("has every sentence in am, om and en, and only known features", () => {
    for (const s of TRUST_SECTIONS) {
      for (const l of ["am", "om", "en"] as const) expect(s.question[l].trim()).not.toBe("");
      for (const x of s.sentences) {
        expect(TRUST_FEATURES).toContain(x.feature);
        for (const l of ["am", "om", "en"] as const) expect(x.text[l].trim()).not.toBe("");
      }
    }
    for (const l of ["am", "om", "en"] as const) expect(Object.values(TRUST_STRINGS[l]).every(Boolean)).toBe(true);
  });

  it("writes the brand the right way in every language", () => {
    const all = JSON.stringify([TRUST_SECTIONS, TRUST_STRINGS]);
    expect(all).not.toContain("ጋልሜ");
    expect(all).toContain("ገልሜ");
  });

  it("shows nothing when nothing is live, and everything when all is", () => {
    expect(trustSections("en", checklist(false))).toEqual([]);
    const all = trustSections("am", checklist(true));
    expect(all).toHaveLength(TRUST_SECTIONS.length);
    expect(all[0].question).toBe(TRUST_SECTIONS[0].question.am);
  });

  it("drops a single pending sentence but keeps the rest of its section", () => {
    const c = checklist(true);
    c.restore_drills = { live: false, evidence: "" };
    const backup = trustSections("en", c).find((s) => s.id === "backup");
    expect(backup?.answer).toEqual(["Every night, in two separate places."]);
    expect(pendingFeatures(c)).toEqual(["restore_drills"]);
  });

  it("uses the app's own words for a feature when it gives them", () => {
    const c = checklist(false);
    c.offline_queue = { live: true, evidence: "t", text: { en: "Fee payments wait on the phone.", am: "ክፍያ", om: "Kaffaltii" } };
    expect(trustSections("en", c)).toEqual([{ id: "offline", question: "What if the power or network goes down?", answer: ["Fee payments wait on the phone."] }]);
    expect(trustSections("om", c)[0].answer).toEqual(["Kaffaltii"]);
  });

  it("falls back to English for an unknown language", () => {
    expect(trustSections("fr", checklist(true))[0].question).toBe("Whose data is it?");
  });

  it("flags a live claim without evidence", () => {
    const c = checklist(false);
    c.offline_queue = { live: true, evidence: " " };
    expect(checklistProblems(c)).toEqual(["offline_queue: live but no evidence"]);
  });
});

describe("security.txt", () => {
  const now = new Date("2026-12-20T08:30:00Z");
  const txt = securityTxt({
    contact: "owner@example.com",
    canonical: "https://app.example/.well-known/security.txt",
    policy: "https://app.example/trust",
    now,
  });

  it("has the RFC 9116 fields with a mailto contact", () => {
    expect(txt).toContain("Contact: mailto:owner@example.com\n");
    expect(txt).toContain("Canonical: https://app.example/.well-known/security.txt\n");
    expect(txt).toContain("Policy: https://app.example/trust\n");
    expect(txt).toContain("Preferred-Languages: en, am, om\n");
    expect(txt.endsWith("\n")).toBe(true);
  });

  it("expires in the future but within a year", () => {
    const m = /Expires: (\S+)/.exec(txt);
    expect(m?.[1]).toBe("2027-06-18T00:00:00Z");
    const capped = securityTxt({ contact: "https://x.example/report", canonical: "c", policy: "p", now, validDays: 5000 });
    expect(capped).toContain("Contact: https://x.example/report\n");
    const exp = new Date(/Expires: (\S+)/.exec(capped)![1]).getTime();
    expect(exp - now.getTime()).toBeLessThan(365 * 86_400_000);
    expect(exp).toBeGreaterThan(now.getTime());
  });
});
