import { describe, expect, it } from "vitest";
import { pitchSheet, PITCH_TRADES } from "./pitch";
import { ANNUAL_MONTHS, formatBirr, GALMEE_PRICES } from "./pricing";

describe("one-page pitch", () => {
  it("prints the price from the one price table, in both languages, for every trade", () => {
    for (const trade of PITCH_TRADES) {
      for (const lang of ["am", "om"]) {
        const s = pitchSheet(trade, lang);
        expect(s.price).toContain(formatBirr(GALMEE_PRICES[trade].basic));
        expect(s.price).not.toContain("{price}");
        expect(s.headline.length).toBeGreaterThan(10);
        expect(s.groups.at(-1)?.items.length).toBeGreaterThanOrEqual(3);
        expect(s.close).toMatch(/10/);
      }
    }
  });

  it("matches the price table the plans were set with", () => {
    expect(GALMEE_PRICES.wholesale.basic).toBe(500);
    expect(GALMEE_PRICES.pharmacy.basic).toBe(600);
    expect(GALMEE_PRICES.school.basic).toBe(900);
    expect(GALMEE_PRICES.garage.basic).toBe(400);
    expect(ANNUAL_MONTHS).toBe(10);
  });

  it("uses the brand spelling ገልሜ in Amharic and Galmee in Afaan Oromo", () => {
    expect(pitchSheet("pharmacy", "am").headline.startsWith("ገልሜ")).toBe(true);
    expect(pitchSheet("pharmacy", "om").headline.startsWith("Galmee")).toBe(true);
    for (const trade of PITCH_TRADES) expect(JSON.stringify(pitchSheet(trade, "am"))).not.toContain("ጋልሜ");
  });

  it("adds the referral code line only for a valid code; English falls back to Amharic", () => {
    expect(pitchSheet("wholesale", "am", "jm k4t9").codeLine).toBe("በኮድ JM-K4T9 ሲመዘገቡ የመጀመሪያው ወር ነፃ ነው።");
    expect(pitchSheet("wholesale", "om", "JM-K4T9").codeLine).toContain("JM-K4T9");
    expect(pitchSheet("wholesale", "am", "JM-K4T0").codeLine).toBeNull();
    expect(pitchSheet("garage", "en").lang).toBe("am");
  });

  it("hands out a copy, so a caller cannot change the shared text", () => {
    const a = pitchSheet("school", "am");
    a.groups[0].items.push("x");
    expect(pitchSheet("school", "am").groups[0].items).not.toContain("x");
  });
});
