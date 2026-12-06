import { describe, expect, it } from "vitest";
import { EXTRACT_SCHEMA, parseExtraction } from "./notebook-extract";
import {
  GEMINI_DEFAULT_MODEL,
  GeminiReadError,
  createGeminiReader,
  geminiReaderFromEnv,
  readingInstruction,
  toGeminiSchema,
} from "./gemini-reader";

const ANSWER = JSON.stringify({ rows: [{ name: "ከበደ", amount: "፭00 ብር", phone: "0911223344", date: null, confidence: 0.8 }] });

function fakeFetch(response: { status?: number; body?: unknown }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(response.body ?? {}), { status: response.status ?? 200 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const okBody = { candidates: [{ content: { parts: [{ text: ANSWER }] }, finishReason: "STOP" }] };
const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0x01])], { type: "image/webp" });

describe("toGeminiSchema", () => {
  it("drops additionalProperties and turns nullable unions into nullable fields", () => {
    const g = toGeminiSchema(EXTRACT_SCHEMA as unknown as Record<string, unknown>);
    const text = JSON.stringify(g);
    expect(text).not.toContain("additionalProperties");
    expect(text).not.toContain('"null"');
    const item = (g.properties as Record<string, Record<string, unknown>>).rows.items as Record<string, unknown>;
    const props = item.properties as Record<string, Record<string, unknown>>;
    expect(props.phone).toMatchObject({ type: "string", nullable: true });
    expect(props.name).toEqual({ type: "string", description: expect.any(String) });
    expect(props.confidence).toMatchObject({ type: "number", minimum: 0, maximum: 1 });
    expect(item.required).toEqual(["name", "amount", "phone", "date", "confidence"]);
    expect(item.propertyOrdering).toEqual(item.required);
    expect((g.properties as Record<string, Record<string, unknown>>).rows.maxItems).toBe(120);
  });
  it("does not change the kit schema it was given", () => {
    toGeminiSchema(EXTRACT_SCHEMA as unknown as Record<string, unknown>);
    expect(EXTRACT_SCHEMA.additionalProperties).toBe(false);
    expect(EXTRACT_SCHEMA.properties.rows.items.properties.phone.type).toEqual(["string", "null"]);
  });
});

describe("createGeminiReader", () => {
  it("sends the photo inline with the key in a header and returns the model's JSON text", async () => {
    const { impl, calls } = fakeFetch({ body: okBody });
    const read = createGeminiReader({ apiKey: "k-123", fetchImpl: impl });
    const text = await read({ photo, kind: "customer_balances", schema: EXTRACT_SCHEMA });
    expect(text).toBe(ANSWER);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_DEFAULT_MODEL}:generateContent`);
    expect(calls[0].url).not.toContain("k-123");
    expect((calls[0].init.headers as Record<string, string>)["x-goog-api-key"]).toBe("k-123");
    const body = JSON.parse(calls[0].init.body as string);
    const parts = body.contents[0].parts;
    expect(parts[1].inline_data).toEqual({ mime_type: "image/webp", data: "/9j/AQ==" });
    expect(body.generationConfig).toMatchObject({ temperature: 0, responseMimeType: "application/json" });
    expect(JSON.stringify(body.generationConfig.responseSchema)).not.toContain("additionalProperties");
    // The answer still goes through the kit's checks.
    const parsed = parseExtraction(text, "customer_balances");
    expect(parsed.ok && parsed.rows[0]).toMatchObject({ name: "ከበደ", value: 50000, phone: "251911223344" });
  });
  it("uses the model named in the environment", async () => {
    const { impl, calls } = fakeFetch({ body: okBody });
    await createGeminiReader({ apiKey: "k", model: "gemini-2.5-pro", fetchImpl: impl })({ photo, kind: "stock_count", schema: EXTRACT_SCHEMA });
    expect(calls[0].url).toContain("/gemini-2.5-pro:generateContent");
    expect(JSON.parse(calls[0].init.body as string).contents[0].parts[0].text).toContain("stock count");
  });
  it("refuses a model name that could change the URL", () => {
    expect(() => createGeminiReader({ apiKey: "k", model: "../x?key=1" })).toThrow(GeminiReadError);
  });
  it("throws on an HTTP error, a blocked prompt or an empty answer", async () => {
    for (const r of [
      { status: 429, body: { error: { message: "quota" } } },
      { body: { promptFeedback: { blockReason: "SAFETY" } } },
      { body: { candidates: [{ content: { parts: [] }, finishReason: "MAX_TOKENS" }] } },
      { body: {} },
    ]) {
      const { impl } = fakeFetch(r);
      await expect(createGeminiReader({ apiKey: "k", fetchImpl: impl })({ photo, kind: "customer_balances", schema: EXTRACT_SCHEMA })).rejects.toBeInstanceOf(
        GeminiReadError,
      );
    }
  });
  it("passes the abort signal through", async () => {
    const { impl, calls } = fakeFetch({ body: okBody });
    const ctrl = new AbortController();
    await createGeminiReader({ apiKey: "k", fetchImpl: impl })({ photo, kind: "customer_balances", schema: EXTRACT_SCHEMA, signal: ctrl.signal });
    expect(calls[0].init.signal).toBe(ctrl.signal);
  });
});

describe("geminiReaderFromEnv", () => {
  it("is off without a key and on with one", () => {
    expect(geminiReaderFromEnv({})).toBeNull();
    expect(geminiReaderFromEnv({ GEMINI_API_KEY: "  " })).toBeNull();
    expect(typeof geminiReaderFromEnv({ GEMINI_API_KEY: "k" })).toBe("function");
  });
});

describe("readingInstruction", () => {
  it("asks for an exact copy, never guesses", () => {
    for (const kind of ["customer_balances", "stock_count"] as const) {
      const t = readingInstruction(kind);
      expect(t).toMatch(/exactly as written/);
      expect(t).toMatch(/Never invent/);
    }
  });
});
