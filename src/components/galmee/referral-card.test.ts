import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReferralCard } from "./referral-card";

describe("ReferralCard", () => {
  it("renders a 58 mm card that the receipt print rules pick up", () => {
    const html = renderToStaticMarkup(createElement(ReferralCard, { code: "JM-K4T9", lang: "am", trade: "wholesale", botUsername: "GalmeeBot", id: "card" }));
    expect(html).toContain('class="galmee-receipt receipt-58');
    expect(html).toContain("w-[58mm]");
    expect(html).toContain('lang="am"');
    expect(html).toContain(">JM-K4T9<");
    expect(html).toContain("https://t.me/GalmeeBot?start=demo_wholesale");
  });

  it("renders in every language and nothing without a valid code", () => {
    for (const lang of ["am", "om", "en"]) {
      const html = renderToStaticMarkup(createElement(ReferralCard, { code: "PH-K4T9", lang, trade: "pharmacy" }));
      expect(html).toContain(">PH-K4T9<");
      expect(html).not.toContain("t.me");
    }
    expect(renderToStaticMarkup(createElement(ReferralCard, { code: "nope", lang: "en", trade: "pharmacy" }))).toBe("");
  });
});
