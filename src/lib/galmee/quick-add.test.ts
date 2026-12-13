import { describe, expect, it } from "vitest";
import {
  QUICK_ADD_STRINGS,
  addRow,
  firstErrorField,
  draftFromEntry,
  nameSeen,
  removeRow,
  newClientRef,
  nextField,
  quickAddTotals,
  retryRow,
  settleRow,
  validateQuickAdd,
  type QuickAddRow,
} from "./quick-add";

describe("quick-add validation", () => {
  it("accepts name + optional phone + balance and normalises them", () => {
    expect(validateQuickAdd({ name: "  Abebe   Kebede ", phone: "0911 22 33 44", balance: "1,250.50 ብር" })).toEqual({
      ok: true,
      entry: { name: "Abebe Kebede", phone: "251911223344", amountSantim: 125050 },
    });
    expect(validateQuickAdd({ name: "Chaltu", phone: "", balance: "300" })).toEqual({
      ok: true,
      entry: { name: "Chaltu", phone: null, amountSantim: 30000 },
    });
    expect(validateQuickAdd({ name: "Hawi", phone: "+251 712 345 678", balance: "፲" }).ok).toBe(false);
    expect(validateQuickAdd({ name: "Hawi", phone: "+251 712 345 678", balance: "10" })).toMatchObject({
      ok: true,
      entry: { phone: "251712345678" },
    });
  });

  it("names every problem and points at the first one", () => {
    const r = validateQuickAdd({ name: " ", phone: "12345", balance: "" });
    expect(r).toEqual({ ok: false, errors: { name: "required", phone: "invalid", balance: "required" } });
    if (!r.ok) expect(firstErrorField(r.errors)).toBe("name");
    const r2 = validateQuickAdd({ name: "Abebe", phone: "", balance: "12 50" });
    expect(r2).toEqual({ ok: false, errors: { balance: "invalid" } });
    expect(validateQuickAdd({ name: "Abebe", phone: "", balance: "0" })).toEqual({ ok: false, errors: { balance: "invalid" } });
  });

  it("strips markup and caps the name length", () => {
    const r = validateQuickAdd({ name: "<b>Tola</b>" + "x".repeat(200), phone: "", balance: "5" });
    expect(r.ok && r.entry.name.startsWith("bTola/b")).toBe(true);
    expect(r.ok && r.entry.name.length).toBe(80);
  });

  it("moves name → phone → balance → save", () => {
    expect(nextField("name")).toBe("phone");
    expect(nextField("phone")).toBe("balance");
    expect(nextField("balance")).toBeNull();
  });
});

describe("quick-add rows", () => {
  const e = (name: string, amountSantim = 1000) => ({ name, phone: null, amountSantim });

  it("keeps 20 sequential entries with their own refs, newest first", () => {
    let rows: QuickAddRow[] = [];
    const refs = Array.from({ length: 20 }, () => newClientRef());
    refs.forEach((ref, i) => {
      rows = addRow(rows, ref, e(`C${i}`, (i + 1) * 100));
    });
    expect(new Set(refs).size).toBe(20);
    expect(rows).toHaveLength(20);
    expect(rows[0].entry.name).toBe("C19");
    refs.forEach((ref) => {
      rows = settleRow(rows, ref, { ok: true });
    });
    expect(quickAddTotals(rows)).toEqual({ saved: 20, savedSantim: 21000, saving: 0, failed: 0 });
  });

  it("re-adding the same ref replaces it instead of duplicating", () => {
    let rows = addRow([], "r1", e("A"));
    rows = addRow(rows, "r1", e("A"));
    expect(rows).toHaveLength(1);
  });

  it("a failed save keeps its ref for the retry", () => {
    let rows = addRow([], "r1", e("A"));
    rows = settleRow(rows, "r1", { ok: false, code: "offline" });
    expect(rows[0]).toMatchObject({ ref: "r1", state: "failed", code: "offline" });
    expect(quickAddTotals(rows).failed).toBe(1);
    rows = retryRow(rows, "r1");
    expect(rows[0]).toEqual({ ref: "r1", entry: e("A"), state: "saving" });
    rows = settleRow(rows, "r1", { ok: true });
    expect(quickAddTotals(rows)).toEqual({ saved: 1, savedSantim: 1000, saving: 0, failed: 0 });
  });

  it("hints at a name already entered (case-insensitive), ignoring failed rows", () => {
    let rows = addRow([], "r1", e("Abebe"));
    expect(nameSeen(rows, " abebe ")).toBe(true);
    expect(nameSeen(rows, "Kebede")).toBe(false);
    rows = settleRow(rows, "r1", { ok: false, code: "generic" });
    expect(nameSeen(rows, "Abebe")).toBe(false);
  });

  it("puts an entry back into the form to add a phone, and round-trips through validation", () => {
    const entry = { name: "Chaltu", phone: null, amountSantim: 125050 };
    expect(draftFromEntry(entry)).toEqual({ name: "Chaltu", phone: "", balance: "1250.50" });
    expect(draftFromEntry({ name: "Tola", phone: "251712345678", amountSantim: 30000 })).toEqual({ name: "Tola", phone: "0712345678", balance: "300" });
    expect(draftFromEntry({ name: "X", phone: null, amountSantim: 5 }).balance).toBe("0.05");
    const back = validateQuickAdd({ ...draftFromEntry(entry), phone: "0911223344" });
    expect(back).toEqual({ ok: true, entry: { name: "Chaltu", phone: "251911223344", amountSantim: 125050 } });
    expect(removeRow(addRow([], "r1", entry), "r1")).toEqual([]);
  });

  it("has every string in all three languages", () => {
    const keys = Object.keys(QUICK_ADD_STRINGS.en).sort();
    expect(Object.keys(QUICK_ADD_STRINGS.am).sort()).toEqual(keys);
    expect(Object.keys(QUICK_ADD_STRINGS.om).sort()).toEqual(keys);
    for (const lang of ["en", "am", "om"] as const) expect(QUICK_ADD_STRINGS[lang].totals(3, "X")).toContain("3");
  });
});
