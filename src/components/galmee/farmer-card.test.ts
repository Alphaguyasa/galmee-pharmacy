// @vitest-environment jsdom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { axeViolations } from "@/lib/galmee/a11y-check";
import { farmerCardModel, farmerCardNumber, parseFarmerCardNumber, type FarmerCardInput } from "@/lib/galmee/farmer-card";
import { decodeQrFrame, type ScanFrame } from "@/lib/galmee/qr-scan";
import { FarmerCards } from "./farmer-card";

const ABEBE: FarmerCardInput = {
  lang: "am",
  collector: "ቡና ሰብሳቢ ደሜ",
  name: "አበበ ከበደ",
  kebele: "ጨርጨር",
  farmerNo: 42,
  code: "3f9a0c1d2e4b5a6978c0d1e2",
  seasonYear: 2019,
};
const ABEBA: FarmerCardInput = { ...ABEBE, name: "አበባ ከበደ", farmerNo: 43, code: "0123456789abcdef01234567" };

const html = (cards: FarmerCardInput[], format: "80" | "a6") => renderToStaticMarkup(createElement(FarmerCards, { cards, format }));

/** Turns a rendered ReceiptQr SVG back into pixels (4 px per module) so the decoder can read it. */
function svgToFrame(svg: string): ScanFrame {
  const dim = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)![1]);
  const scale = 4;
  const side = dim * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (const [, c, r] of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    for (let y = 0; y < scale; y++) {
      for (let x = 0; x < scale; x++) {
        const i = ((Number(r) * scale + y) * side + Number(c) * scale + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
    }
  }
  return { data, width: side, height: side };
}

const svgs = (out: string) => [...out.matchAll(/<svg[\s\S]*?<\/svg>/g)].map((m) => m[0]);

describe("farmer card numbers", () => {
  it("prints at least four digits and reads typed forms back", () => {
    expect(farmerCardNumber(42)).toBe("F-0042");
    expect(farmerCardNumber(12345)).toBe("F-12345");
    expect(farmerCardNumber(0)).toBeNull();
    expect(farmerCardNumber(4.5)).toBeNull();
    for (const typed of ["F-0042", "f42", "F 42", "0042", "42"]) expect(parseFarmerCardNumber(typed)).toBe(42);
    for (const typed of ["", "F-", "0", "F-42x", "A7K2MP"]) expect(parseFarmerCardNumber(typed)).toBeNull();
  });
});

describe("farmerCardModel", () => {
  it("refuses a farmer without a valid card code, number or name", () => {
    expect(farmerCardModel({ ...ABEBE, code: null })).toBeNull();
    expect(farmerCardModel({ ...ABEBE, code: "3F9A0C1D2E4B5A6978C0D1E2" })).toBeNull();
    expect(farmerCardModel({ ...ABEBE, code: "3f9a0c1d" })).toBeNull();
    expect(farmerCardModel({ ...ABEBE, farmerNo: 0 })).toBeNull();
    expect(farmerCardModel({ ...ABEBE, name: "  " })).toBeNull();
  });
  it("leaves out an absent kebele or season and falls back to English", () => {
    const m = farmerCardModel({ ...ABEBE, lang: "fr", kebele: "", seasonYear: null })!;
    expect(m.lang).toBe("en");
    expect(m.kebeleLine).toBeNull();
    expect(m.seasonLine).toBeNull();
    expect(m.title).toBe("Farmer card");
  });
});

describe("FarmerCards", () => {
  it("80 mm: the QR decodes back to the card code, and no figures are printed", () => {
    const out = html([ABEBE], "80");
    expect(out).toContain("receipt-80");
    expect(out).toContain('data-width="80"');
    const [qr] = svgs(out);
    expect(decodeQrFrame(svgToFrame(qr))).toBe(ABEBE.code);
    expect(out).toContain("F-0042");
    expect(out).toContain("የ2019 ዓ.ም. ምርት ዘመን");
    // The code itself is only in the QR, never as text; no birr amounts on the card.
    expect(out.replace(qr, "")).not.toContain(ABEBE.code);
    expect(out).not.toMatch(/ብር|birr|ETB/i);
    expect(out).toMatchSnapshot();
  });

  it("A6: one page per card, each QR reads its own farmer's code", () => {
    const out = html([ABEBE, ABEBA, { ...ABEBE, farmerNo: 44, code: "bad" }], "a6");
    expect(out).toContain("receipt-a6");
    expect(out.match(/class="farmer-card /g)).toHaveLength(2);
    expect(svgs(out).map((s) => decodeQrFrame(svgToFrame(s)))).toEqual([ABEBE.code, ABEBA.code]);
    expect(out).toContain('aria-label="የካርድ QR ኮድ፣ F-0043"');
    expect(out).toMatchSnapshot();
  });

  it("renders nothing when no card is printable", () => {
    expect(html([{ ...ABEBE, code: "" }], "80")).toBe("");
    expect(html([], "a6")).toBe("");
  });

  it.each(["am", "om", "en"])("passes the axe checks in %s", async (lang) => {
    const out = html([{ ...ABEBE, lang }, { ...ABEBA, lang }], "80");
    expect(await axeViolations(out, lang)).toEqual([]);
  });
});
