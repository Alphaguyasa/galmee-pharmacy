import { describe, expect, it } from "vitest";
import { chargedSeconds, readWithCap, type CapClient } from "./voice-cap";
import type { VoicePath } from "./voice-reader";

const input = { audio: new Uint8Array([1, 2, 3]), mimeType: "audio/webm", target: ["sale"] as const, lang: "am" as const };
const draft = { kind: "sale" as const, item: "ORS", qty: 2, price: null, method: "cash" as const };

function fakeClient(tryAnswer: { data: unknown; error: unknown } | Error) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const client = {
    rpc(fn: string, args: Record<string, unknown>) {
      calls.push({ fn, args });
      if (fn === "llm_try") return tryAnswer instanceof Error ? Promise.reject(tryAnswer) : Promise.resolve(tryAnswer);
      return Promise.resolve({ data: true, error: null });
    },
  } as unknown as CapClient;
  return { client, calls };
}

function fakePath(via: "gemini" | "stt" = "gemini") {
  let n = 0;
  const path: VoicePath = async () => {
    n++;
    return { draft, transcript: "ሁለት ኦአርኤስ", via };
  };
  return { path, count: () => n };
}

describe("voice spend cap", () => {
  it("charges at least what the file size implies, 1..30 seconds", () => {
    expect(chargedSeconds(3.2, 2000)).toBe(4);
    expect(chargedSeconds(1, 20_000)).toBe(10); // a client claiming 1 s for 10 s of audio pays for 10
    expect(chargedSeconds("x", 10)).toBe(1);
    expect(chargedSeconds(500, 10)).toBe(30);
  });

  it("asks the budget first, then records the real seconds and cost", async () => {
    const { client, calls } = fakeClient({ data: { allowed: true, usage_id: 7 }, error: null });
    const p = fakePath("stt");
    const r = await readWithCap(client, p.path, input, 12);
    expect(r.draft).toEqual(draft);
    expect(calls[0]).toEqual({ fn: "llm_try", args: { p_path: "m4", p_units: 12 } });
    expect(calls[1].fn).toBe("llm_settle");
    expect(calls[1].args).toMatchObject({ p_usage_id: 7, p_units: 12 });
    expect(Number(calls[1].args.p_birr)).toBeCloseTo(12 * (0.016 / 60) * 155, 4);
  });

  it("fails closed: over the cap, cap missing or erroring means no paid call", async () => {
    for (const [answer, error] of [
      [{ data: { allowed: false, fallback: true, reason: "over_cap" }, error: null }, "over_cap"],
      [{ data: null, error: { code: "PGRST202" } }, "cap_unavailable"],
      [new Error("down"), "cap_unavailable"],
    ] as const) {
      const p = fakePath();
      const r = await readWithCap(fakeClient(answer).client, p.path, input, 5);
      expect([r.draft, r.error]).toEqual([null, error]);
      expect(p.count()).toBe(0);
    }
  });
});
