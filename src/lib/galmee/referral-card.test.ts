import { describe, expect, it } from "vitest";
import { referralCardModel } from "./referral-card";

describe("referral card", () => {
  it("prints the normalized code, the rule and both ways to ask for a demo", () => {
    const m = referralCardModel({ code: "ph k4t9", lang: "en", trade: "pharmacy", botUsername: "GalmeeBot", phone: " +251 911 000 000 " });
    expect(m).toMatchObject({
      code: "PH-K4T9",
      rule: "Sign up with this code and you both get a free month.",
      demoLink: "https://t.me/GalmeeBot?start=demo_pharmacy",
      demoText: "send /demo to @GalmeeBot on Telegram",
      phoneLine: "call +251 911 000 000",
    });
  });

  it("speaks Amharic and Afaan Oromo, English otherwise", () => {
    expect(referralCardModel({ code: "JM-K4T9", lang: "am", trade: "wholesale" })?.rule).toContain("ነፃ ወር");
    expect(referralCardModel({ code: "JM-K4T9", lang: "om", trade: "wholesale" })?.brand).toBe("Galmee");
    expect(referralCardModel({ code: "JM-K4T9", lang: "fr", trade: "wholesale" })?.lang).toBe("en");
  });

  it("prints nothing for a missing or broken code", () => {
    expect(referralCardModel({ code: null, lang: "en", trade: "pharmacy" })).toBeNull();
    expect(referralCardModel({ code: "PH-K4T0", lang: "en", trade: "pharmacy" })).toBeNull();
    expect(referralCardModel({ code: "XX-K4T9", lang: "en", trade: "pharmacy" })).toBeNull();
  });

  it("leaves out a malformed bot name or phone instead of printing it", () => {
    const m = referralCardModel({ code: "PH-K4T9", lang: "en", trade: "pharmacy", botUsername: "bad name<script>", phone: "call me" });
    expect(m).toMatchObject({ demoLink: null, demoText: null, phoneLine: null, ask: null });
    const only = referralCardModel({ code: "PH-K4T9", lang: "en", trade: "pharmacy", phone: "0911000000" });
    expect(only).toMatchObject({ ask: "To see a demo:", phoneLine: "call 0911000000", demoLink: null });
  });
});
