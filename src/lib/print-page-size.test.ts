import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// CSS knows only these paper names; any other name is dropped without a warning and the default paper is used.
const NAMED = /^(a5|a4|a3|b5|b4|jis-b5|jis-b4|letter|legal|ledger)$/i;

describe("print page sizes", () => {
  it("uses a paper name CSS knows, or millimetres", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const sizes = [...css.matchAll(/@page[^{]*\{[^}]*?\bsize:\s*([^;}]+)/g)].map((m) => m[1].trim());
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) {
      const words = size.split(/\s+/).filter((w) => !/^(portrait|landscape)$/.test(w));
      expect(words.every((w) => NAMED.test(w) || /^[\d.]+(mm|cm|in)$/.test(w)), size).toBe(true);
    }
  });
});
