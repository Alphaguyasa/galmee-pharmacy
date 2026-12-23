import { describe, expect, it } from "vitest";
import { mergeSales, readSaleQuery } from "./find-sale";

describe("finding a sale", () => {
  it("reads the receipt number however it is typed", () => {
    for (const typed of ["PS-000123", "ps-123", "PS 123", "000123", " 123 "]) {
      expect(readSaleQuery(typed), typed).toEqual({ kind: "number", receiptNo: "PS-000123" });
    }
    expect(readSaleQuery("1234567")).toEqual({ kind: "number", receiptNo: "PS-1234567" });
    expect(readSaleQuery("0")).toBeNull();
  });

  it("takes anything else as a name and drops what the database would read as a pattern", () => {
    expect(readSaleQuery("Paracetamol 500")).toEqual({ kind: "words", words: "Paracetamol 500" });
    expect(readSaleQuery("ፓራሲታሞል")).toEqual({ kind: "words", words: "ፓራሲታሞል" });
    expect(readSaleQuery("Qoricha dhukkuba onnee (0.5), ba'e")).toEqual({ kind: "words", words: "Qoricha dhukkuba onnee (0.5), ba'e" });
    expect(readSaleQuery('a%",name_en.ilike.*\\')).toEqual({ kind: "words", words: "a ,name en.ilike." });
    for (const nothing of ["", " ", "a", "%%", undefined, ["PS-1"]]) expect(readSaleQuery(nothing)).toBeNull();
  });

  it("shows each sale once, newest first", () => {
    const s = (id: string, at: string) => ({ id, at });
    const r = mergeSales([[s("a", "2026-12-01"), s("b", "2026-12-03")], [s("b", "2026-12-03"), s("c", "2026-12-02")]], 2);
    expect(r).toEqual({ sales: [s("b", "2026-12-03"), s("c", "2026-12-02")], more: true });
  });
});
