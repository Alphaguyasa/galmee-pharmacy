import { describe, expect, it } from "vitest";
import { ethiopicNumeral, numbersIn } from "./am-numbers";
import { cleanName, draftFromTranscript, makeDraft, parseDraft, type VoiceDraft } from "./voice-intent";
import {
  GEMINI_ENDPOINT, MAX_AUDIO_BYTES, STT_ENDPOINT, checkAudio, createGeminiVoice, createSttVoice, voiceChain, voiceFromEnv,
  voiceSchemaForGemini, worthVoiceFallback, VoiceReadError,
} from "./voice-reader";

describe("spoken Amharic numbers", () => {
  it.each([
    ["ሁለት መቶ", 200], ["አስራ አምስት", 15], ["ሁለት ሺ አምስት መቶ", 2500], ["መቶ ሃምሳ", 150], ["በሰባ", 70],
    ["ሦስት ሺህ", 3000], ["ሀያ አምስት", 25], ["ግማሽ", 0.5], ["1,250", 1250], ["2.5", 2.5], ["፪፻፶", 250], ["ለሁለት", 2],
    ["ስድሳ", 60], ["አሥር", 10], ["መቶ ሃምሳ ሺ", 150000],
  ])("%s = %d", (words, value) => {
    expect(numbersIn(words).map((n) => n.value)).toEqual([value]);
  });

  it("a word that is not a number ends the number, and names starting like a preposition are not numbers", () => {
    expect(numbersIn("ለማ ሁለት መቶ ኪሎ በሰባ ብር").map((n) => n.value)).toEqual([200, 70]);
    expect(numbersIn("ለቦንሳ ገመዳ")).toEqual([]);
    expect(ethiopicNumeral("፲፭")).toBe(15);
    expect(ethiopicNumeral("፻")).toBe(100);
    expect(ethiopicNumeral("12")).toBeNull();
  });
});

// Ten fixture utterances for the three drafts: what the speech-to-text path would write, what the single-call
// model would answer for the same recording, and the one draft both must end in.
type Fixture = { said: string; model: Record<string, unknown>; draft: VoiceDraft; target?: ("weighing" | "repayment" | "sale")[] };
const m = (kind: string, name: string | null, quantity: number | null, amount: number | null, method: string | null, transcript: string) =>
  ({ kind, name, quantity, amount, method, transcript, confidence: 0.9 });

const FIXTURES: Fixture[] = [
  { said: "ለቦንሳ ገመዳ ሁለት መቶ ኪሎ በሰባ ብር", model: m("weighing", "ቦንሳ ገመዳ", 200, 70, null, "ለቦንሳ ገመዳ ሁለት መቶ ኪሎ በሰባ ብር"),
    draft: { kind: "weighing", farmer: "ቦንሳ ገመዳ", kg: 200, pricePerKg: 70, nameAlt: "ለቦንሳ ገመዳ" } },
  { said: "ቶላ ዋቅጅራ መቶ ሃምሳ ኪሎ በስልሳ አምስት ብር", model: m("weighing", "ቶላ ዋቅጅራ", 150, 65, null, "ቶላ ዋቅጅራ መቶ ሃምሳ ኪሎ በስልሳ አምስት ብር"),
    draft: { kind: "weighing", farmer: "ቶላ ዋቅጅራ", kg: 150, pricePerKg: 65 } },
  { said: "ለአቶ ደሳለኝ ሰማንያ አምስት ኪሎ", model: m("weighing", "ደሳለኝ", 85, null, null, "ለአቶ ደሳለኝ ሰማንያ አምስት ኪሎ"),
    draft: { kind: "weighing", farmer: "ደሳለኝ", kg: 85, pricePerKg: null, nameAlt: "ለአቶ ደሳለኝ" } },
  { said: "ጫልቱ 1,250 ኪሎ በ72 ብር", model: m("weighing", "ጫልቱ", 1250, 72, null, "ጫልቱ 1,250 ኪሎ በ72 ብር"),
    draft: { kind: "weighing", farmer: "ጫልቱ", kg: 1250, pricePerKg: 72 } },
  { said: "አበበ ከበደ አምስት መቶ ብር ከፈለ", model: m("repayment", "አበበ ከበደ", null, 500, "cash", "አበበ ከበደ አምስት መቶ ብር ከፈለ"),
    draft: { kind: "repayment", customer: "አበበ ከበደ", amount: 500, method: "cash" } },
  { said: "አልማዝ ሁለት ሺ ብር በቴሌብር ከፈለች", model: m("repayment", "አልማዝ", null, 2000, "telebirr", "አልማዝ ሁለት ሺ ብር በቴሌብር ከፈለች"),
    draft: { kind: "repayment", customer: "አልማዝ", amount: 2000, method: "telebirr" } },
  { said: "ለማ ሶስት መቶ ሃያ ብር ከፈለ", model: m("repayment", "ለማ", null, 320, "cash", "ለማ ሶስት መቶ ሃያ ብር ከፈለ"),
    draft: { kind: "repayment", customer: "ለማ", amount: 320, method: "cash" } },
  { said: "ሁለት ፓራሲታሞል በሃምሳ ብር", model: m("sale", "ፓራሲታሞል", 2, 50, "cash", "ሁለት ፓራሲታሞል በሃምሳ ብር"),
    draft: { kind: "sale", item: "ፓራሲታሞል", qty: 2, price: 50, method: "cash" } },
  { said: "አንድ ኦአርኤስ በዱቤ", model: m("sale", "ኦአርኤስ", 1, null, "credit", "አንድ ኦአርኤስ በዱቤ"),
    draft: { kind: "sale", item: "ኦአርኤስ", qty: 1, price: null, method: "credit" } },
  { said: "አስር አሞክሲሲሊን ካፕሱል በ120 ብር በቴሌብር", model: m("sale", "አሞክሲሲሊን ካፕሱል", 10, 120, "telebirr", "አስር አሞክሲሲሊን ካፕሱል በ120 ብር በቴሌብር"),
    draft: { kind: "sale", item: "አሞክሲሲሊን ካፕሱል", qty: 10, price: 120, method: "telebirr" } },
];

const AUDIO = { audio: new Uint8Array([79, 103, 103, 83, 1, 2, 3]), mimeType: "audio/ogg;codecs=opus", lang: "am" as const };
const ALL = ["weighing", "repayment", "sale"] as const;

function fakeGemini(answer: unknown, status = 200) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    const text = typeof answer === "string" ? answer : JSON.stringify(answer);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

function fakeStt(transcript: string, status = 200) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ results: transcript ? [{ alternatives: [{ transcript, confidence: 0.8 }] }] : [] }), { status });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe("the ten fixture utterances give the same checked draft on both paths", () => {
  it.each(FIXTURES.map((f) => [f.said, f] as const))("%s", async (_said, f) => {
    const target = f.target ?? [...ALL];
    // Text path alone.
    expect(draftFromTranscript(f.said, target)).toEqual(f.draft);
    // Speech-to-text path (same text path behind Google STT).
    const stt = fakeStt(f.said);
    const viaStt = await createSttVoice({ apiKey: "k", fetchImpl: stt.fetchImpl })({ ...AUDIO, target });
    expect(viaStt).toEqual({ draft: f.draft, transcript: f.said, via: "stt" });
    // Single-call model path: the model's fields, checked; the model never sets nameAlt (the screen matches the name).
    const g = fakeGemini(f.model);
    const viaGemini = await createGeminiVoice({ apiKey: "k", fetchImpl: g.fetchImpl })({ ...AUDIO, target });
    const expected: Record<string, unknown> = { ...f.draft };
    delete expected.nameAlt;
    expect(viaGemini.draft).toEqual(expected);
    expect(viaGemini.via).toBe("gemini");
  });
});

describe("checks on every draft", () => {
  it("rejects missing, out-of-range or marked-up fields", () => {
    expect(makeDraft({ kind: "weighing", name: "ቶላ", quantity: 0, amount: 70, method: null })).toBeNull();
    expect(makeDraft({ kind: "weighing", name: "ቶላ", quantity: 200_000, amount: 70, method: null })).toBeNull();
    expect(makeDraft({ kind: "repayment", name: "ቶላ", quantity: null, amount: 500, method: "credit" })).toBeNull();
    expect(makeDraft({ kind: "sale", name: "ORS", quantity: 1.5, amount: 10, method: "cash" })).toBeNull();
    expect(makeDraft({ kind: "sale", name: "<b>x</b>", quantity: 1, amount: 10, method: "cash" })).toBeNull();
    expect(makeDraft({ kind: "delete_all", name: "x", quantity: 1, amount: 1, method: null })).toBeNull();
    expect(cleanName("  ቦንሳ   ገመዳ ")).toBe("ቦንሳ ገመዳ");
    expect(cleanName("200")).toBeNull();
    expect(cleanName("a".repeat(61))).toBeNull();
  });

  it("a screen only accepts its own kinds", () => {
    expect(draftFromTranscript("አበበ አምስት መቶ ብር ከፈለ", ["weighing"])).toBeNull();
    expect(parseDraft(JSON.stringify(FIXTURES[0].model), ["sale"]).draft).toBeNull();
  });

  it("unsure, unclear or malformed model answers give no draft but keep the transcript", () => {
    expect(parseDraft(JSON.stringify({ ...FIXTURES[0].model, confidence: 0.4 })).draft).toBeNull();
    expect(parseDraft(JSON.stringify({ ...FIXTURES[0].model, kind: "unclear" }))).toEqual({ draft: null, transcript: FIXTURES[0].said });
    expect(parseDraft("not json")).toEqual({ draft: null, transcript: null });
    expect(parseDraft("[1,2]")).toEqual({ draft: null, transcript: null });
  });

  it("text the reader cannot place gives no draft instead of a guess", () => {
    expect(draftFromTranscript("ሰላም ነው")).toBeNull();
    expect(draftFromTranscript("ዛሬ ብዙ ሰው መጣ ሁለት")).toBeNull();
    expect(draftFromTranscript("አበበ በዱቤ ከፈለ መቶ ብር")).toBeNull(); // paid "on credit" makes no sense: no draft
  });
});

describe("the speech step", () => {
  it("sends one Gemini call with the audio inline and a schema Gemini accepts", async () => {
    const g = fakeGemini(FIXTURES[0].model);
    await createGeminiVoice({ apiKey: "secret", fetchImpl: g.fetchImpl })({ ...AUDIO, target: ["weighing"] });
    expect(g.calls).toHaveLength(1);
    expect(g.calls[0].url).toBe(`${GEMINI_ENDPOINT}/gemini-2.5-flash:generateContent`);
    const parts = (g.calls[0].body.contents as { parts: Record<string, unknown>[] }[])[0].parts;
    expect(parts[1]).toEqual({ inline_data: { mime_type: "audio/ogg", data: "T2dnUwECAw==" } });
    expect(String(parts[0].text)).toContain("weighing");
    expect(String(parts[0].text)).not.toContain("repayment");
    expect(JSON.stringify(voiceSchemaForGemini())).not.toContain("null,");
    expect(JSON.stringify(voiceSchemaForGemini())).not.toContain("additionalProperties");
  });

  it("a model draft that fails the checks still gets the free text-path read of its transcript", async () => {
    const g = fakeGemini({ ...FIXTURES[4].model, amount: -5 });
    const r = await createGeminiVoice({ apiKey: "k", fetchImpl: g.fetchImpl })({ ...AUDIO, target: [...ALL] });
    expect(r).toEqual({ draft: FIXTURES[4].draft, transcript: FIXTURES[4].said, via: "gemini" });
  });

  it("speech-to-text asks for Amharic Opus and refuses Afaan Oromo until its gate", async () => {
    const s = fakeStt(FIXTURES[0].said);
    await createSttVoice({ apiKey: "k", fetchImpl: s.fetchImpl })({ ...AUDIO, target: [...ALL] });
    expect(s.calls[0].url).toBe(STT_ENDPOINT);
    expect(s.calls[0].body.config).toMatchObject({ languageCode: "am-ET", encoding: "OGG_OPUS", sampleRateHertz: 16000 });
    await expect(createSttVoice({ apiKey: "k", fetchImpl: s.fetchImpl })({ ...AUDIO, lang: "om", target: [...ALL] })).rejects.toThrow("lang_not_supported");
    expect(s.calls).toHaveLength(1);
  });

  it("falls back to speech-to-text only for failures it can fix, and never throws", async () => {
    const stt = fakeStt(FIXTURES[7].said);
    const sttPath = createSttVoice({ apiKey: "k", fetchImpl: stt.fetchImpl });
    for (const status of [429, 503]) {
      const chain = voiceChain([createGeminiVoice({ apiKey: "k", fetchImpl: fakeGemini({}, status).fetchImpl }), sttPath]);
      expect((await chain({ ...AUDIO, target: [...ALL] })).via).toBe("stt");
    }
    const refused = voiceChain([createGeminiVoice({ apiKey: "k", fetchImpl: fakeGemini({}, 400).fetchImpl }), sttPath]);
    expect(await refused({ ...AUDIO, target: [...ALL] })).toEqual({ draft: null, transcript: null, via: "none", error: "http_error_400" });
    const down = voiceChain([createSttVoice({ apiKey: "k", fetchImpl: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch })]);
    expect((await down({ ...AUDIO, target: [...ALL] })).error).toBe("network");
    expect(worthVoiceFallback(new VoiceReadError("no_text"))).toBe(true);
    expect(worthVoiceFallback(new DOMException("x", "AbortError"))).toBe(false);
  });

  it("refuses empty, oversized and non-audio uploads before any call", async () => {
    const g = fakeGemini(FIXTURES[0].model);
    const chain = voiceChain([createGeminiVoice({ apiKey: "k", fetchImpl: g.fetchImpl })]);
    expect((await chain({ ...AUDIO, audio: new Uint8Array(), target: [...ALL] })).error).toBe("no_audio");
    expect((await chain({ ...AUDIO, audio: new Uint8Array(MAX_AUDIO_BYTES + 1), target: [...ALL] })).error).toBe("too_long");
    expect((await chain({ ...AUDIO, mimeType: "image/png", target: [...ALL] })).error).toBe("bad_type");
    expect(g.calls).toHaveLength(0);
    expect(checkAudio(AUDIO)).toBeNull();
  });

  it("is off without keys and follows VOICE_READER", () => {
    expect(voiceFromEnv({})).toBeNull();
    expect(voiceFromEnv({ VOICE_READER: "gemini", GOOGLE_STT_API_KEY: "s" })).toBeNull();
    expect(voiceFromEnv({ GEMINI_API_KEY: "g" })).not.toBeNull();
    expect(voiceFromEnv({ VOICE_READER: "stt", GOOGLE_STT_API_KEY: "s" })).not.toBeNull();
    expect(() => createGeminiVoice({ apiKey: "k", model: "../x" })).toThrow("bad_model_name");
  });
});
