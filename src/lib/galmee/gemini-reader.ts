/**
 * Notebook camera, reading step: a `PageReader` backed by the Gemini API (generateContent with an inline image).
 *
 * The key is read on the server from GEMINI_API_KEY and never reaches the browser. Without a key the reader is
 * simply not available (`geminiReaderFromEnv` returns null) and the screen says reading is switched off.
 * The model answers in JSON shaped by EXTRACT_SCHEMA (converted to Gemini's schema dialect below); the answer is
 * still checked by `parseExtraction` afterwards, so a wrong or partial answer never reaches the owner unchecked.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import type { ImportKind } from "./notebook-import";
import type { PageReader } from "./notebook-read";

export const GEMINI_DEFAULT_MODEL = "gemini-2.5-flash";
export const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

type JsonSchema = { [key: string]: unknown };

/**
 * Gemini's response schema is an OpenAPI subset: no `additionalProperties`, and a nullable field is
 * `{ type: "string", nullable: true }` instead of `type: ["string", "null"]`. Everything else used by
 * EXTRACT_SCHEMA (description, required, items, maxItems, minimum, maximum) carries over.
 */
export function toGeminiSchema(schema: JsonSchema): JsonSchema {
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "additionalProperties") continue;
    if (key === "type" && Array.isArray(value)) {
      const types = value.filter((t) => t !== "null");
      out.type = types[0];
      if (types.length !== value.length) out.nullable = true;
    } else if (key === "properties" && value && typeof value === "object") {
      out.properties = Object.fromEntries(
        Object.entries(value as Record<string, JsonSchema>).map(([name, sub]) => [name, toGeminiSchema(sub)]),
      );
    } else if (key === "items" && value && typeof value === "object") {
      out.items = toGeminiSchema(value as JsonSchema);
    } else if (key === "required" && Array.isArray(value)) {
      out.required = [...value];
      out.propertyOrdering = [...value];
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** What the model is told. Plain and strict: copy what is written, never guess or add lines. */
export function readingInstruction(kind: ImportKind): string {
  const what =
    kind === "customer_balances"
      ? "a shop's credit notebook: each line is a customer who owes money, usually a name, an amount in birr, sometimes a phone number and a date"
      : "a stock count sheet: each line is an item name and the quantity counted";
  return [
    `This photo is one page of ${what}.`,
    "Read every line in order from top to bottom and return it as JSON matching the schema.",
    "Copy names exactly as written, in the script they are written in (Ge'ez/Amharic or Latin). Do not translate or correct spelling.",
    "Copy the amount or quantity exactly as written, including Ethiopic numerals if used. Do not add up or convert anything.",
    "Use null for a phone number or date that is not on the line.",
    "Skip lines that are crossed out or marked as paid, headings, and page totals.",
    "Set confidence below 0.6 for any line that is hard to read. Never invent a line that is not on the page.",
    "If the page has no readable lines, return an empty rows array.",
  ].join("\n");
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

export class GeminiReadError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "GeminiReadError";
  }
}

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

export function createGeminiReader(opts: {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
}): PageReader {
  const model = opts.model?.trim() || GEMINI_DEFAULT_MODEL;
  if (!/^[a-z0-9][a-z0-9.\-]*$/i.test(model)) throw new GeminiReadError("bad_model_name");
  const doFetch = opts.fetchImpl ?? fetch;

  return async ({ photo, kind, schema, signal }) => {
    const mimeType = photo.type || "image/jpeg";
    const body = {
      contents: [
        {
          role: "user",
          parts: [{ text: readingInstruction(kind) }, { inline_data: { mime_type: mimeType, data: await blobToBase64(photo) } }],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: toGeminiSchema(schema as unknown as JsonSchema),
      },
    };
    const res = await doFetch(`${GEMINI_ENDPOINT}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": opts.apiKey },
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    });
    // The error body may echo request details; only the status is kept.
    if (!res.ok) throw new GeminiReadError("http_error", res.status);
    const json = (await res.json()) as GeminiResponse;
    if (json.promptFeedback?.blockReason) throw new GeminiReadError("blocked");
    const candidate = json.candidates?.[0];
    const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new GeminiReadError(candidate?.finishReason ? `no_text_${candidate.finishReason}` : "no_text");
    return text;
  };
}

/** The reader configured from the server environment, or null when GEMINI_API_KEY is not set. */
export function geminiReaderFromEnv(env: Record<string, string | undefined> = process.env): PageReader | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return createGeminiReader({ apiKey, model: env.GEMINI_MODEL });
}
