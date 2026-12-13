/**
 * Notebook camera, reading step: a `PageReader` backed by the OpenAI Chat Completions API (gpt-4o-mini by default),
 * the fallback when the primary reader (Gemini) is unavailable.
 *
 * Same contract as gemini-reader.ts: the same instruction text, the same EXTRACT_SCHEMA (sent as a JSON schema
 * response format), and the answer is still checked by `parseExtraction` afterwards. `store: false` keeps the
 * request out of the provider's stored completions; API traffic is not used for training by default.
 * The key is read on the server from OPENAI_API_KEY and never reaches the browser.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import { readingInstruction } from "./gemini-reader";
import type { PageReader } from "./notebook-read";

export const OPENAI_DEFAULT_MODEL = "gpt-4o-mini";
export const OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions";

export class OpenAIReadError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "OpenAIReadError";
  }
}

type ChatResponse = {
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
};

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return `data:${blob.type || "image/jpeg"};base64,${btoa(binary)}`;
}

export function createOpenAIReader(opts: { apiKey: string; model?: string; fetchImpl?: typeof fetch }): PageReader {
  const model = opts.model?.trim() || OPENAI_DEFAULT_MODEL;
  if (!/^[a-z0-9][a-z0-9.\-]*$/i.test(model)) throw new OpenAIReadError("bad_model_name");
  const doFetch = opts.fetchImpl ?? fetch;

  return async ({ photo, kind, schema, signal }) => {
    const body = {
      model,
      temperature: 0,
      store: false,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: readingInstruction(kind) },
            { type: "image_url", image_url: { url: await blobToDataUrl(photo), detail: "high" } },
          ],
        },
      ],
      // Not "strict": the schema uses minimum/maximum/maxItems; parseExtraction enforces them anyway.
      response_format: { type: "json_schema", json_schema: { name: "notebook_page", schema } },
    };
    const res = await doFetch(OPENAI_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.apiKey}` },
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    });
    // The error body may echo request details; only the status is kept.
    if (!res.ok) throw new OpenAIReadError("http_error", res.status);
    const json = (await res.json()) as ChatResponse;
    const choice = json.choices?.[0];
    if (choice?.message?.refusal) throw new OpenAIReadError("blocked");
    const text = choice?.message?.content ?? "";
    if (!text) throw new OpenAIReadError(choice?.finish_reason ? `no_text_${choice.finish_reason}` : "no_text");
    return text;
  };
}
