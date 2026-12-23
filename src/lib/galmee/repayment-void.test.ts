import { describe, expect, it } from "vitest";
import { cleanReason, countsForCustomer, statementMarks, voidProblem, voidStrings } from "./repayment-void";

const voids = [{ id: "v1", payment_id: "p1", reason: "Wrong amount", created_by_name: "Almaz", created_at: "2026-12-23T08:00:00Z" }];
const refs = [
  { id: "l1", ref_table: "sales", ref_id: "s1" },
  { id: "l2", ref_table: "payments", ref_id: "p1" },
  { id: "l3", ref_table: "repayment_voids", ref_id: "v1" },
  { id: "l4", ref_table: "payments", ref_id: "p2" },
  { id: "l5", ref_table: null, ref_id: null },
];

describe("statementMarks", () => {
  const marks = statementMarks(refs, voids);
  it("knows the payment that was taken back, its correction and one that still counts", () => {
    expect(marks.get("l2")).toEqual({ kind: "voided", reason: "Wrong amount", by: "Almaz", at: "2026-12-23T08:00:00Z" });
    expect(marks.get("l3")).toMatchObject({ kind: "correction", reason: "Wrong amount" });
    expect(marks.get("l4")).toEqual({ kind: "repayment", paymentId: "p2" });
  });
  it("leaves sales and notebook balances alone", () => {
    expect(marks.has("l1")).toBe(false);
    expect(marks.has("l5")).toBe(false);
  });
  it("keeps the mistake and its correction out of what the customer is sent", () => {
    expect(refs.filter((r) => countsForCustomer(marks.get(r.id))).map((r) => r.id)).toEqual(["l1", "l4", "l5"]);
  });
});

describe("reason and problems", () => {
  it("wants 3 to 200 letters and tidies spaces", () => {
    expect(cleanReason("  wrong   amount ")).toBe("wrong amount");
    expect(cleanReason("ab")).toBeNull();
    expect(cleanReason("x".repeat(201))).toBeNull();
    expect(cleanReason(undefined)).toBeNull();
  });
  it("reads the database's answers", () => {
    expect(voidProblem("already_voided")).toBe("already");
    expect(voidProblem("not_a_repayment")).toBe("notFound");
    expect(voidProblem("not_allowed")).toBe("notAllowed");
    expect(voidProblem("locked")).toBe("readOnly");
    expect(voidProblem("fetch failed")).toBe("generic");
  });
  it("says everything in three languages, each reason long enough for the database", () => {
    for (const lang of ["am", "om", "en"]) {
      const s = voidStrings(lang);
      expect(Object.values(s.problems).every(Boolean)).toBe(true);
      expect(s.reasons.every((r) => cleanReason(r) === r)).toBe(true);
    }
    expect(voidStrings("xx")).toBe(voidStrings("en"));
  });
});
