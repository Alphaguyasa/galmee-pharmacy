/**
 * Notebook camera: which vision model reads the page. One `PageReader` interface, two providers, one switch.
 *
 * NOTEBOOK_READER (server env) picks the provider:
 *   "gemini" — Gemini only (GEMINI_API_KEY, optional GEMINI_MODEL);
 *   "openai" — OpenAI only (OPENAI_API_KEY, optional OPENAI_MODEL);
 *   "auto" or unset — Gemini first; when it fails for a reason another provider can fix (rate limit, server error,
 *     no answer, network), the same page goes to OpenAI once. A provider without its key is skipped.
 * No key at all: null, and the screen says reading is switched off.
 * Both providers get the same instruction and EXTRACT_SCHEMA, and every answer still goes through parseExtraction.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import { GeminiReadError, createGeminiReader } from "./gemini-reader";
import { OpenAIReadError, createOpenAIReader } from "./openai-reader";
import type { PageReader } from "./notebook-read";

export type ReaderChoice = "gemini" | "openai" | "auto";
type Env = Record<string, string | undefined>;

export function readerChoice(env: Env): ReaderChoice {
  const v = env.NOTEBOOK_READER?.trim().toLowerCase();
  return v === "gemini" || v === "openai" ? v : "auto";
}

/** Failures the other provider may not have: worth one more try there. A bad request or a refusal is not. */
export function worthFallback(e: unknown): boolean {
  if (e instanceof GeminiReadError || e instanceof OpenAIReadError) {
    if (e.message === "http_error") return e.status === 429 || (e.status ?? 0) >= 500 || e.status === 408;
    return e.message.startsWith("no_text");
  }
  if (e instanceof DOMException && e.name === "AbortError") return false; // the caller's timeout: stop
  return e instanceof TypeError; // fetch network failure
}

export function withFallback(primary: PageReader, fallback: PageReader): PageReader {
  return async (input) => {
    try {
      return await primary(input);
    } catch (e) {
      if (!worthFallback(e) || input.signal?.aborted) throw e;
      return fallback(input);
    }
  };
}

export function pageReaderFromEnv(env: Env = process.env, fetchImpl?: typeof fetch): PageReader | null {
  const choice = readerChoice(env);
  const gKey = env.GEMINI_API_KEY?.trim();
  const oKey = env.OPENAI_API_KEY?.trim();
  const gemini = gKey ? createGeminiReader({ apiKey: gKey, model: env.GEMINI_MODEL, fetchImpl }) : null;
  const openai = oKey ? createOpenAIReader({ apiKey: oKey, model: env.OPENAI_MODEL, fetchImpl }) : null;
  if (choice === "gemini") return gemini;
  if (choice === "openai") return openai;
  if (gemini && openai) return withFallback(gemini, openai);
  return gemini ?? openai;
}

/** Whether this deployment can read notebook photos at all. */
export function pageReadingAvailable(env: Env = process.env): boolean {
  const choice = readerChoice(env);
  const g = Boolean(env.GEMINI_API_KEY?.trim());
  const o = Boolean(env.OPENAI_API_KEY?.trim());
  return choice === "gemini" ? g : choice === "openai" ? o : g || o;
}
