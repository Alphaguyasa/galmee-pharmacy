import { describe, expect, it } from "vitest";
import { confirmDraft, confirmFailure, confirmStrings, newConfirmRef, type ConfirmClient } from "./notebook-confirm";

const ROWS = [
  { line: 1, name: "አበበ ከበደ", value: 12500, phone: "251911223344" },
  { line: 3, name: "Chaltu", value: 300, phone: null },
];

function fake(res: { data: unknown; error: { message: string; code?: string } | null } | Error) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const client: ConfirmClient = {
    async rpc(fn, args) {
      calls.push({ fn, args });
      if (res instanceof Error) throw res;
      return res;
    },
  };
  return { client, calls };
}

describe("confirmDraft", () => {
  it("sends the checked rows with the client reference and returns the summary", async () => {
    const { client, calls } = fake({ data: { draft: "d", rows: 2, created: 1, matched: 1, total_santim: 12800 }, error: null });
    const r = await confirmDraft({ client, draftId: "d1", rows: ROWS, clientRef: "nb-ref-1234" });
    expect(r).toEqual({ ok: true, rows: 2, created: 1, matched: 1, totalSantim: 12800 });
    expect(calls).toEqual([
      { fn: "import_draft_confirm", args: { p_id: "d1", p_rows: ROWS, p_client_ref: "nb-ref-1234" } },
    ]);
  });

  it("does not call the database with no rows", async () => {
    const { client, calls } = fake({ data: null, error: null });
    expect(await confirmDraft({ client, draftId: "d1", rows: [], clientRef: "nb-ref-1234" })).toEqual({ ok: false, reason: "invalid" });
    expect(calls).toHaveLength(0);
  });

  it("points at the line the database refused", async () => {
    const amb = fake({ data: null, error: { message: "ambiguous_customer:7", code: "22023" } });
    expect(await confirmDraft({ client: amb.client, draftId: "d", rows: ROWS, clientRef: "nb-ref-1234" })).toEqual({
      ok: false, reason: "ambiguous", line: 7,
    });
    const bad = fake({ data: null, error: { message: "invalid_row:3", code: "22023" } });
    expect(await confirmDraft({ client: bad.client, draftId: "d", rows: ROWS, clientRef: "nb-ref-1234" })).toEqual({
      ok: false, reason: "bad_line", line: 3,
    });
  });

  it("treats a thrown network error or an odd answer as a plain failure", async () => {
    expect(await confirmDraft({ client: fake(new Error("offline")).client, draftId: "d", rows: ROWS, clientRef: "nb-ref-1234" }))
      .toEqual({ ok: false, reason: "failed" });
    expect(await confirmDraft({ client: fake({ data: { rows: "2" }, error: null }).client, draftId: "d", rows: ROWS, clientRef: "nb-ref-1234" }))
      .toEqual({ ok: false, reason: "failed" });
  });
});

describe("confirmFailure", () => {
  it("maps database errors", () => {
    expect(confirmFailure({ message: "draft_closed", code: "22023" })).toEqual({ reason: "closed" });
    expect(confirmFailure({ message: "kind_not_supported", code: "0A000" })).toEqual({ reason: "not_supported" });
    expect(confirmFailure({ message: "invalid_rows", code: "22023" })).toEqual({ reason: "invalid" });
    expect(confirmFailure({ message: "bad_client_ref", code: "22023" })).toEqual({ reason: "invalid" });
    expect(confirmFailure({ message: "draft_not_found", code: "P0002" })).toEqual({ reason: "not_found" });
    expect(confirmFailure({ message: "not_allowed", code: "42501" })).toEqual({ reason: "not_allowed" });
    expect(confirmFailure({ message: "permission denied for function import_draft_confirm" })).toEqual({ reason: "failed" });
    expect(confirmFailure(null)).toEqual({ reason: "failed" });
  });
});

describe("newConfirmRef", () => {
  it("is unique and within the database's 8 to 80 characters", () => {
    const a = newConfirmRef(), b = newConfirmRef();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(a.length).toBeLessThanOrEqual(80);
  });
});

describe("confirmStrings", () => {
  it("has every message in am, om and en, with the line number", () => {
    const reasons = ["not_allowed", "not_found", "closed", "not_supported", "invalid", "failed"] as const;
    for (const lang of ["en", "am", "om"]) {
      const s = confirmStrings(lang);
      for (const reason of reasons) expect(s.failure({ reason }).length).toBeGreaterThan(5);
      expect(s.failure({ reason: "ambiguous", line: 4 })).toContain("4");
      expect(s.failure({ reason: "bad_line", line: 9 })).toContain("9");
      expect(s.done({ rows: 3, created: 1, matched: 2, totalSantim: 50000 }, "500.00")).toContain("500.00");
    }
    expect(confirmStrings("fr")).toBe(confirmStrings("en"));
  });
});
