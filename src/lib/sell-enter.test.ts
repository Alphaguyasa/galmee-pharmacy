import { describe, expect, it } from "vitest";
import { looksLikeCode, pickOnEnter } from "./sell-enter";

type Row = { id: string; sku: string | null; ok: boolean };
const sellable = (r: Row) => r.ok;
const para: Row = { id: "para", sku: "6291107000014", ok: true };
const paraSyrup: Row = { id: "syrup", sku: "SY-120", ok: true };
const expired: Row = { id: "old", sku: "4000000000001", ok: false };

describe("pickOnEnter", () => {
  it("adds the one medicine with exactly that code, even among other matches", () => {
    expect(pickOnEnter(" 6291107000014 ", [paraSyrup, para], sellable)).toEqual({ kind: "add", item: para });
    expect(pickOnEnter("sy-120", [paraSyrup, para], sellable)).toEqual({ kind: "add", item: paraSyrup });
  });

  it("shows a blocked exact match instead of adding it, so the reason is visible", () => {
    expect(pickOnEnter("4000000000001", [expired], sellable)).toEqual({ kind: "show", items: [expired] });
  });

  it("shows every medicine sharing a code", () => {
    const twin = { ...para, id: "twin" };
    expect(pickOnEnter("6291107000014", [para, twin], sellable)).toEqual({ kind: "show", items: [para, twin] });
  });

  it("takes the only sellable search result, never one of several", () => {
    expect(pickOnEnter("para", [para], sellable)).toEqual({ kind: "add", item: para });
    expect(pickOnEnter("para", [para, paraSyrup], sellable)).toEqual({ kind: "show", items: [para, paraSyrup] });
    expect(pickOnEnter("old", [expired], sellable)).toEqual({ kind: "show", items: [expired] });
  });

  it("says not found only for something that looks like a code", () => {
    expect(pickOnEnter("12345678", [], sellable)).toEqual({ kind: "not_found" });
    expect(pickOnEnter("aspirin", [], sellable)).toEqual({ kind: "show", items: [] });
  });
});

describe("looksLikeCode", () => {
  it.each([
    ["6291107000014", true],
    ["SY-120", true],
    ["A12", false],
    ["para 500", false],
    ["paracetamol", false],
  ])("%s → %s", (text, want) => expect(looksLikeCode(text)).toBe(want));
});
