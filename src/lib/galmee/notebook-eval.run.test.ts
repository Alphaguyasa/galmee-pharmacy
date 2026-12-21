/**
 * Notebook camera quality gate, run against a real test set with the real reader.
 *
 *   NOTEBOOK_EVAL_DIR=/path/to/pages GEMINI_API_KEY=... npm run eval:notebook
 *
 * The folder holds one `<id>.json` truth file per page (see `EvalPage` in notebook-eval.ts) next to its photo.
 * Keep it outside the repo: real pages carry real customers' names and phones. Each raw answer is saved to
 * `<folder>/answers/<id>.json` so a change to the instruction can be compared line by line.
 * Prints the per-field table and fails when the gate fails. Skipped (not failed) when NOTEBOOK_EVAL_DIR is unset,
 * so the normal test run never calls a paid API.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXTRACT_SCHEMA, parseExtraction, type ExtractedRow } from "./notebook-extract";
import { formatReport, gateVerdict, parseEvalPage, scoreSet, DEFAULT_THRESHOLDS, type EvalPage } from "./notebook-eval";
import { pageReaderFromEnv } from "./page-reader";

const dir = process.env.NOTEBOOK_EVAL_DIR?.trim();
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic" };

function envShare(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 && v <= 1 ? v : fallback;
}

describe.skipIf(!dir)("notebook reading gate", () => {
  it("reads every page and meets the thresholds", { timeout: 15 * 60_000 }, async () => {
    const folder = dir as string;
    const reader = pageReaderFromEnv();
    expect(reader, "no reader: set GEMINI_API_KEY and/or OPENAI_API_KEY").not.toBeNull();

    const pages: EvalPage[] = [];
    for (const file of readdirSync(folder).filter((f) => f.endsWith(".json")).sort()) {
      const parsed = parseEvalPage(JSON.parse(readFileSync(join(folder, file), "utf8")));
      if (!parsed.ok) throw new Error(`${file}: ${parsed.problem}`);
      pages.push(parsed.page);
    }

    mkdirSync(join(folder, "answers"), { recursive: true });
    const readings = new Map<string, ExtractedRow[] | { failure: string }>();
    for (const p of pages) {
      const ext = p.photo.split(".").pop()!.toLowerCase();
      const photo = new Blob([readFileSync(join(folder, p.photo))], { type: MIME[ext] });
      try {
        const text = await reader!({ photo, kind: p.kind, schema: EXTRACT_SCHEMA, signal: AbortSignal.timeout(90_000) });
        writeFileSync(join(folder, "answers", `${p.id}.json`), text);
        const r = parseExtraction(text, p.kind);
        readings.set(p.id, r.ok ? r.rows : { failure: r.reason });
      } catch (e) {
        readings.set(p.id, { failure: e instanceof Error ? e.message : "error" });
      }
    }

    const score = scoreSet(pages, readings);
    const verdict = gateVerdict(score, {
      ...DEFAULT_THRESHOLDS,
      amount: envShare("NOTEBOOK_EVAL_AMOUNT", DEFAULT_THRESHOLDS.amount),
      rows: envShare("NOTEBOOK_EVAL_ROWS", DEFAULT_THRESHOLDS.rows),
    });
    console.log(`\n${formatReport(score, verdict)}\n`);
    expect(verdict.reasons).toEqual([]);
  });
});
