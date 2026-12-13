import { describe, expect, it } from "vitest";
import { EXTRACT_SCHEMA, parseExtraction } from "./notebook-extract";
import { GEMINI_ENDPOINT, GeminiReadError } from "./gemini-reader";
import { OPENAI_DEFAULT_MODEL, OPENAI_ENDPOINT, OpenAIReadError, createOpenAIReader } from "./openai-reader";
import { pageReaderFromEnv, pageReadingAvailable, readerChoice, withFallback, worthFallback } from "./page-reader";

// One fixture page: what a model should answer for a 3-line credit notebook page.
const PAGE = {
  rows: [
    { name: "ከበደ", amount: "፭00 ብር", phone: "0911223344", date: null, confidence: 0.9 },
    { name: "Almaz T.", amount: "1,250", phone: null, date: "12/3", confidence: 0.8 },
    { name: "ሙሉ", amount: "??", phone: null, date: null, confidence: 0.3 },
  ],
};
const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0x01])], { type: "image/jpeg" });
const input = { photo, kind: "customer_balances" as const, schema: EXTRACT_SCHEMA };

type Call = { url: string; body: Record<string, unknown>; headers: Record<string, string> };
/** Answers like each provider: Gemini candidates, OpenAI choices. `status` per provider simulates outages. */
function providers(status: { gemini?: number; openai?: number } = {}) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
    const isGemini = url.startsWith(GEMINI_ENDPOINT);
    const s = (isGemini ? status.gemini : status.openai) ?? 200;
    if (s !== 200) return new Response("{}", { status: s });
    const text = JSON.stringify(PAGE);
    const body = isGemini
      ? { candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] }
      : { choices: [{ message: { content: text }, finish_reason: "stop" }] };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("both providers, same page, same schema", () => {
  it("Gemini and OpenAI answers parse to the same checked rows", async () => {
    const p = providers();
    const g = pageReaderFromEnv({ NOTEBOOK_READER: "gemini", GEMINI_API_KEY: "g" }, p.impl)!;
    const o = pageReaderFromEnv({ NOTEBOOK_READER: "openai", OPENAI_API_KEY: "o" }, p.impl)!;
    const fromGemini = parseExtraction(await g(input), "customer_balances");
    const fromOpenAI = parseExtraction(await o(input), "customer_balances");
    expect(fromOpenAI).toEqual(fromGemini);
    expect(p.calls.map((c) => c.url.startsWith(GEMINI_ENDPOINT))).toEqual([true, false]);
  });

  it("OpenAI gets the unchanged schema, the same instruction, the photo, and store: false", async () => {
    const p = providers();
    await createOpenAIReader({ apiKey: "sk-test", fetchImpl: p.impl })(input);
    const [call] = p.calls;
    expect(call.url).toBe(OPENAI_ENDPOINT);
    expect(call.headers.Authorization).toBe("Bearer sk-test");
    expect(call.body.model).toBe(OPENAI_DEFAULT_MODEL);
    expect(call.body.store).toBe(false);
    expect(call.body.temperature).toBe(0);
    const fmt = call.body.response_format as { type: string; json_schema: { schema: unknown } };
    expect(fmt.type).toBe("json_schema");
    expect(fmt.json_schema.schema).toEqual(EXTRACT_SCHEMA);
    const content = (call.body.messages as { content: { type: string; text?: string; image_url?: { url: string } }[] }[])[0].content;
    expect(content[0].text).toContain("Never invent a line");
    expect(content[1].image_url?.url).toBe("data:image/jpeg;base64,/9j/AQ==");
  });

  it("OpenAI errors keep only the status, and a refusal or empty answer is an error", async () => {
    const p = providers({ openai: 401 });
    await expect(createOpenAIReader({ apiKey: "k", fetchImpl: p.impl })(input)).rejects.toMatchObject({ message: "http_error", status: 401 });
    const refusal = (async () => new Response(JSON.stringify({ choices: [{ message: { content: null, refusal: "no" } }] }))) as unknown as typeof fetch;
    await expect(createOpenAIReader({ apiKey: "k", fetchImpl: refusal })(input)).rejects.toMatchObject({ message: "blocked" });
    const empty = (async () => new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "length" }] }))) as unknown as typeof fetch;
    await expect(createOpenAIReader({ apiKey: "k", fetchImpl: empty })(input)).rejects.toMatchObject({ message: "no_text_length" });
    expect(() => createOpenAIReader({ apiKey: "k", model: "../x" })).toThrow("bad_model_name");
  });
});

describe("the switch", () => {
  it("auto: Gemini first, OpenAI once when Gemini is down", async () => {
    const p = providers({ gemini: 503 });
    const r = pageReaderFromEnv({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o" }, p.impl)!;
    expect(JSON.parse(await r(input))).toEqual(PAGE);
    expect(p.calls.map((c) => (c.url.startsWith(GEMINI_ENDPOINT) ? "gemini" : "openai"))).toEqual(["gemini", "openai"]);
  });

  it("auto: a bad request is not retried elsewhere", async () => {
    const p = providers({ gemini: 400 });
    const r = pageReaderFromEnv({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o" }, p.impl)!;
    await expect(r(input)).rejects.toBeInstanceOf(GeminiReadError);
    expect(p.calls).toHaveLength(1);
  });

  it("auto with one key uses that provider; no key means reading is off", () => {
    expect(pageReaderFromEnv({ OPENAI_API_KEY: "o" })).toBeTypeOf("function");
    expect(pageReaderFromEnv({ GEMINI_API_KEY: " " })).toBeNull();
    expect(pageReaderFromEnv({ NOTEBOOK_READER: "openai", GEMINI_API_KEY: "g" })).toBeNull();
    expect(pageReadingAvailable({ GEMINI_API_KEY: "g" })).toBe(true);
    expect(pageReadingAvailable({ NOTEBOOK_READER: "openai", GEMINI_API_KEY: "g" })).toBe(false);
    expect(pageReadingAvailable({})).toBe(false);
    expect(readerChoice({ NOTEBOOK_READER: " OpenAI " })).toBe("openai");
    expect(readerChoice({ NOTEBOOK_READER: "other" })).toBe("auto");
  });

  it("which failures are worth a second provider", () => {
    expect(worthFallback(new GeminiReadError("http_error", 429))).toBe(true);
    expect(worthFallback(new GeminiReadError("http_error", 500))).toBe(true);
    expect(worthFallback(new OpenAIReadError("http_error", 403))).toBe(false);
    expect(worthFallback(new GeminiReadError("no_text_SAFETY"))).toBe(true);
    expect(worthFallback(new GeminiReadError("blocked"))).toBe(false);
    expect(worthFallback(new TypeError("fetch failed"))).toBe(true);
    expect(worthFallback(new DOMException("timeout", "AbortError"))).toBe(false);
    expect(worthFallback(new Error("x"))).toBe(false);
  });

  it("an aborted read is not sent to the fallback", async () => {
    const ac = new AbortController();
    let fallbackCalls = 0;
    const r = withFallback(
      async () => {
        ac.abort();
        throw new GeminiReadError("http_error", 503);
      },
      async () => {
        fallbackCalls++;
        return "{}";
      },
    );
    await expect(r({ ...input, signal: ac.signal })).rejects.toBeInstanceOf(GeminiReadError);
    expect(fallbackCalls).toBe(0);
  });
});
