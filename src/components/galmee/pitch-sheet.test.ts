import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PitchSheet } from "./pitch-sheet";

describe("PitchSheet", () => {
  it("renders the A5 sheet with headline, both groups, price and code", () => {
    const html = renderToStaticMarkup(createElement(PitchSheet, { trade: "wholesale", lang: "am", code: "JM-K4T9" }));
    expect(html).toContain('class="galmee-a5-sheet');
    expect(html).toContain("max-w-[148mm]");
    expect(html).toContain('lang="am"');
    expect(html).toContain("<h1");
    expect(html.match(/<h2/g)?.length).toBe(2); // notebook, then Galmee
    expect(html).toContain("500 ብር");
    expect(html).toContain("JM-K4T9");
  });

  it("renders in Afaan Oromo without a code line", () => {
    const html = renderToStaticMarkup(createElement(PitchSheet, { trade: "pharmacy", lang: "om" }));
    expect(html).toContain('lang="om"');
    expect(html).toContain("qarshii 600");
    expect(html).not.toContain("border-dashed");
  });
});
