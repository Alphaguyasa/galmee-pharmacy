import { describe, expect, it } from "vitest";
import { REMINDER_MAX, refillErrorCode, refillMessage, reminderKey } from "./refill-reminder";

describe("refill reminder message", () => {
  const p = { customer: "Almaz", item: "Metformin 500 mg", pharmacy: "Abebe Pharmacy" };

  it("names the medicine and the pharmacy and says how to stop, in each language", () => {
    for (const lang of ["am", "om", "en"] as const) {
      const text = refillMessage(lang, p);
      expect(text).toContain("Metformin 500 mg");
      expect(text).toContain("Abebe Pharmacy");
      expect(text).toContain("Almaz");
    }
    expect(refillMessage("en", p)).toMatch(/stop/);
  });

  it("stays under the server limit with very long names, keeping the medicine name whole", () => {
    const text = refillMessage("am", { customer: "x".repeat(500), item: "Amoxicillin 500 mg capsules", pharmacy: "y".repeat(500) });
    expect(text.length).toBeLessThanOrEqual(REMINDER_MAX);
    expect(text).toContain("Amoxicillin 500 mg capsules");
  });
});

describe("refill reminder errors", () => {
  it("maps server refusals", () => {
    expect(refillErrorCode("no_consent")).toBe("no_consent");
    expect(refillErrorCode("recently_sent")).toBe("recently_sent");
    expect(refillErrorCode("no_contact")).toBe("no_contact");
    expect(refillErrorCode("item_not_found")).toBe("not_found");
    expect(refillErrorCode("Could not find the function public.ph_queue_refill_reminder(p_body, p_customer, p_item) in the schema cache", "PGRST202")).toBe("unavailable");
    expect(refillErrorCode("relation does not exist", "42P01")).toBe("unavailable");
    expect(refillErrorCode("boom")).toBe("generic");
  });

  it("keys a customer and medicine pair", () => {
    expect(reminderKey("c", "i")).toBe("c:i");
  });
});
