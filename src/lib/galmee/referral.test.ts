import { describe, expect, it } from "vitest";
import { layoutText, receiptModel, renderTelegramText, type ReceiptData } from "./receipt";
import { isReferralCode, normalizeReferralCode, REFERRAL_ALPHABET, REFERRAL_PREFIX, referralFooterLine } from "./referral";

const sale: ReceiptData = {
  tenant: { name: "Abebe Wholesale" },
  no: "WH-000042",
  kind: "sale",
  lines: [{ name: "Cooking oil 20 L", qty: 2, price: 3100, total: 6200 }],
  totals: { due: 6200, paid: 6200, method: "cash" },
  ethDate: "Tahsas 11, 2019",
  gregDate: "20 Dec 2026",
  lang: "en",
};

describe("referral codes", () => {
  it("normalizes what people type and refuses look-alike characters", () => {
    expect(normalizeReferralCode("jm k4t9")).toBe("JM-K4T9");
    expect(normalizeReferralCode("JMK4T9")).toBe("JM-K4T9");
    expect(normalizeReferralCode("JM-K0T9")).toBeNull(); // zero
    expect(normalizeReferralCode("JM-KIT9")).toBeNull(); // I
    expect(normalizeReferralCode("ZZ-K4T9")).toBeNull(); // unknown trade
    expect(normalizeReferralCode("JM-K4T")).toBeNull();
    expect(isReferralCode("JM-K4T9")).toBe(true);
    expect(isReferralCode("jm-k4t9")).toBe(false);
  });

  it("has one distinct prefix per app and an alphabet without 0, O, 1, I, L", () => {
    const prefixes = Object.values(REFERRAL_PREFIX);
    expect(new Set(prefixes).size).toBe(prefixes.length);
    expect(REFERRAL_ALPHABET).not.toMatch(/[0O1IL]/);
  });
});

describe("referral footer line", () => {
  it("renders the code in all three languages", () => {
    const lines = (["am", "om", "en"] as const).map((lang) => referralFooterLine({ enabled: true, code: "JM-K4T9", lang }));
    expect(lines).toMatchInlineSnapshot(`
      [
        "ገልሜ — የነጋዴ ደብተር በስልክ። በኮድ JM-K4T9 ሲመዘገቡ ለሁለታችሁም ነፃ ወር።",
        "Galmee — galmee daldalaa bilbila irratti. Koodii JM-K4T9 fayyadamuun yoo galmooftan, lamaan keessanuu ji'a tokko bilisaan.",
        "Galmee — the business book on your phone. Sign up with code JM-K4T9 and you both get a free month.",
      ]
    `);
  });

  it("is absent when switched off, without a code, or with a broken code", () => {
    expect(referralFooterLine({ enabled: false, code: "JM-K4T9", lang: "am" })).toBeNull();
    expect(referralFooterLine({ enabled: true, code: null, lang: "am" })).toBeNull();
    expect(referralFooterLine({ enabled: true, code: "JM-00", lang: "am" })).toBeNull();
  });

  it("prints above the brand line on paper, in fixed-width text and on Telegram", () => {
    const referralLine = referralFooterLine({ enabled: true, code: "JM-K4T9", lang: "en" });
    const m = receiptModel({ ...sale, referralLine });
    expect(m.footer).toEqual(["Thank you", referralLine, "Galmee · WH-000042"]);
    const text = layoutText({ ...sale, referralLine }, 58);
    expect(text.every((l) => [...l].length <= 32)).toBe(true);
    expect(text.join(" ")).toContain("JM-K4T9");
    const tg = renderTelegramText({ ...sale, referralLine });
    expect(tg.indexOf("JM-K4T9")).toBeLessThan(tg.indexOf("— Abebe Wholesale"));
  });

  it("leaves the receipt unchanged when off", () => {
    const off = referralFooterLine({ enabled: false, code: "JM-K4T9", lang: "en" });
    expect(receiptModel({ ...sale, referralLine: off })).toEqual(receiptModel(sale));
    expect(renderTelegramText({ ...sale, referralLine: off })).toBe(renderTelegramText(sale));
  });
});
