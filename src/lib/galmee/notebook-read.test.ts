import { describe, expect, it } from "vitest";
import { beginReadFailure, readDraft, type PageReader, type ReadClient } from "./notebook-read";

const PATH = "3f1c2b9a-7d4e-4c1a-9b2f-0a1b2c3d4e5f/9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d.webp";
const GOOD = JSON.stringify({ rows: [{ name: "አበበ", amount: "1,250", phone: null, date: null, confidence: 0.9 }] });

function fake(o: {
  begin?: { data: unknown; error: { message: string; code?: string } | null };
  download?: { data: Blob | null; error: { message: string } | null };
  save?: { data: unknown; error: { message: string } | null };
} = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const downloads: string[] = [];
  const client: ReadClient = {
    storage: {
      from: (bucket) => ({
        async download(path) {
          downloads.push(`${bucket}:${path}`);
          return o.download ?? { data: new Blob(["img"], { type: "image/webp" }), error: null };
        },
      }),
    },
    async rpc(fn, args) {
      calls.push({ fn, args });
      if (fn === "import_draft_begin_read") return o.begin ?? { data: [{ kind: "customer_balances", photo_path: PATH }], error: null };
      return o.save ?? { data: true, error: null };
    },
  };
  return { client, calls, downloads };
}

describe("readDraft", () => {
  it("begins the read, reads the photo, saves the checked rows", async () => {
    const { client, calls, downloads } = fake();
    let seenKind = "";
    const reader: PageReader = async ({ kind, schema }) => {
      seenKind = kind;
      expect(schema.additionalProperties).toBe(false);
      return GOOD;
    };
    const r = await readDraft({ client, draftId: "d1", reader });
    expect(r.ok && r.rows[0]).toMatchObject({ name: "አበበ", value: 125000 });
    expect(seenKind).toBe("customer_balances");
    expect(downloads).toEqual([`galmee-imports:${PATH}`]);
    expect(calls.map((c) => c.fn)).toEqual(["import_draft_begin_read", "import_draft_save_reading"]);
    expect(calls[1].args.p_id).toBe("d1");
  });
  it("never calls the reader when the database refuses (cap, role, closed)", async () => {
    for (const [message, code, reason] of [
      ["daily_read_cap", "54000", "daily_cap"],
      ["too_many_reads", "54000", "too_many_reads"],
      ["not_allowed", "42501", "not_allowed"],
      ["draft_closed", "22023", "closed"],
      ["draft_not_found", "P0002", "not_found"],
    ] as const) {
      const { client } = fake({ begin: { data: null, error: { message, code } } });
      let called = false;
      const r = await readDraft({ client, draftId: "d1", reader: async () => ((called = true), GOOD) });
      expect(r).toEqual({ ok: false, reason });
      expect(called).toBe(false);
    }
  });
  it("does not save when the photo is missing, the reader fails or answers nonsense", async () => {
    const a = fake({ download: { data: null, error: { message: "Object not found" } } });
    expect(await readDraft({ client: a.client, draftId: "d1", reader: async () => GOOD })).toEqual({ ok: false, reason: "photo_missing" });
    const b = fake();
    expect(await readDraft({ client: b.client, draftId: "d1", reader: async () => { throw new Error("503"); } })).toEqual({ ok: false, reason: "reader_failed" });
    const c = fake();
    expect(await readDraft({ client: c.client, draftId: "d1", reader: async () => "I see a notebook" })).toEqual({ ok: false, reason: "unreadable" });
    for (const f of [a, b, c]) expect(f.calls.map((x) => x.fn)).not.toContain("import_draft_save_reading");
  });
  it("stops a slow reader", async () => {
    const { client } = fake();
    const reader: PageReader = ({ signal }) =>
      new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    expect(await readDraft({ client, draftId: "d1", reader, timeoutMs: 20 })).toEqual({ ok: false, reason: "reader_failed" });
  });
  it("reports a refused save", async () => {
    const { client } = fake({ save: { data: false, error: null } });
    expect(await readDraft({ client, draftId: "d1", reader: async () => GOOD })).toEqual({ ok: false, reason: "save_failed" });
  });
  it("maps unknown begin errors to reader_failed", () => {
    expect(beginReadFailure({ message: "boom" })).toBe("reader_failed");
  });
});

describe("readStrings", () => {
  it("has a message for every failure in every language", async () => {
    const { readStrings, canRetryRead } = await import("./notebook-read");
    const reasons = ["reading_off", "not_allowed", "not_found", "closed", "too_many_reads", "daily_cap", "photo_missing", "reader_failed", "unreadable", "save_failed"] as const;
    for (const lang of ["en", "am", "om", "fr"]) {
      const t = readStrings(lang);
      for (const r of reasons) expect(t.failures[r].length).toBeGreaterThan(10);
    }
    expect(readStrings("fr")).toBe(readStrings("en"));
    expect(canRetryRead("reader_failed")).toBe(true);
    expect(canRetryRead("daily_cap")).toBe(false);
    expect(canRetryRead("unreadable")).toBe(false);
  });
});

describe("storedRows", () => {
  it("returns the saved rows in shape and refuses anything else", async () => {
    const { storedRows } = await import("./notebook-read");
    const good = [{ line: 1, name: "አበበ", value: 125000, phone: null, dateText: null, confidence: 0.9, flags: [] }];
    expect(storedRows(good)).toEqual(good);
    expect(storedRows([{ ...good[0], value: null, flags: ["amount_unreadable"] }])?.[0].value).toBeNull();
    for (const bad of [null, [], "x", [{ ...good[0], line: 0 }], [{ ...good[0], value: -1 }], [{ ...good[0], value: 1.5 }], [{ ...good[0], flags: ["hack"] }], [{ ...good[0], name: 3 }], [{ ...good[0], confidence: "1" }]]) {
      expect(storedRows(bad)).toBeNull();
    }
  });
});
