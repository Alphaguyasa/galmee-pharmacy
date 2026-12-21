/**
 * Spoken entries language gate, run against a real recorded test set with every configured voice path.
 *
 *   VOICE_EVAL_DIR=/path/to/recordings GEMINI_API_KEY=... [GOOGLE_STT_API_KEY=...] npm run eval:voice
 *
 * The folder holds one `<id>.json` truth file per recording (see `VoiceCase` in voice-eval.ts) next to its audio.
 * Keep it outside the repo: these are real people's voices. Each path (Gemini single call, Google STT am-ET) is
 * scored on its own, the table is printed, and `<folder>/verdict.md` gets the tables and a SHIP/HOLD line per
 * language, ready to copy into the decision note. A HOLD is a valid result, not a failed run; the run fails only
 * on a bad truth file or when no path is configured. Skipped when VOICE_EVAL_DIR is unset, so `npm test` never
 * calls a paid API.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { audioMime, formatVoiceReport, parseVoiceCase, scoreVoice, type VoiceCase } from "./voice-eval";
import type { VoiceDraft } from "./voice-intent";
import { createGeminiVoice, createSttVoice, type VoicePath } from "./voice-reader";

const dir = process.env.VOICE_EVAL_DIR?.trim();

describe.skipIf(!dir)("voice language gate", () => {
  it("scores every recording on every configured path", { timeout: 30 * 60_000 }, async () => {
    const folder = dir as string;
    const paths: [string, VoicePath][] = [];
    const g = process.env.GEMINI_API_KEY?.trim();
    const s = process.env.GOOGLE_STT_API_KEY?.trim();
    if (g) paths.push(["gemini", createGeminiVoice({ apiKey: g, model: process.env.GEMINI_VOICE_MODEL })]);
    if (s) paths.push(["stt", createSttVoice({ apiKey: s })]);
    expect(paths.length, "no voice path: set GEMINI_API_KEY and/or GOOGLE_STT_API_KEY").toBeGreaterThan(0);

    const cases: VoiceCase[] = [];
    for (const file of readdirSync(folder).filter((f) => f.endsWith(".json")).sort()) {
      const parsed = parseVoiceCase(JSON.parse(readFileSync(join(folder, file), "utf8")));
      if (!parsed.ok) throw new Error(`${file}: ${parsed.problem}`);
      cases.push(parsed.c);
    }
    expect(cases.length, "no truth files in the folder").toBeGreaterThan(0);

    const reports: string[] = [];
    for (const [label, path] of paths) {
      const results = new Map<string, VoiceDraft | null>();
      for (const c of cases) {
        try {
          const audio = new Uint8Array(readFileSync(join(folder, c.audio)));
          const r = await path({ audio, mimeType: audioMime(c.audio), target: c.target, lang: c.lang, signal: AbortSignal.timeout(30_000) });
          results.set(c.id, r.draft);
        } catch {
          results.set(c.id, null);
        }
      }
      reports.push(formatVoiceReport(label, scoreVoice(cases, results)));
    }
    const text = reports.join("\n\n");
    console.log(`\n${text}\n`);
    writeFileSync(join(folder, "verdict.md"), `# Voice language gate, ${new Date().toISOString().slice(0, 10)}\n\n\`\`\`\n${text}\n\`\`\`\n`);
  });
});
