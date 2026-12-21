/**
 * Spoken entries, language gate: scores what a voice path made of recorded utterances against what was really
 * meant, so a language (Afaan Oromo first) is switched on only when it is good enough.
 *
 * A test set is a folder kept OUT of the repo (real voices) with one `<id>.json` truth file per recording, in the
 * shape of `VoiceCase`: language, speaker, the screen's target, and the draft the person meant.
 * What counts is intent-level accuracy, not word error rate, because the person confirms every draft:
 *   intent — right kind, and every number and the payment method exactly right (what changes money);
 *   name   — the farmer / customer / item name right too (spacing, case and punctuation ignored);
 *   empty  — no draft at all (the screen says "say it again"): annoying, never wrong;
 *   wrong  — a draft with a wrong kind, number or method: the dangerous one, listed by id.
 * `voiceGate` for a language passes only with enough utterances from enough speakers and intent ≥ 80 %.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import { normalizeName } from "./notebook-eval";
import type { VoiceDraft, VoiceKind, VoiceTarget } from "./voice-intent";

export type VoiceLang = "am" | "om" | "en";

export type VoiceCase = {
  id: string;
  lang: VoiceLang;
  /** Who spoke (an initial or code, never a full name); the gate needs more than one. */
  speaker: string;
  /** Audio file name inside the test-set folder. */
  audio: string;
  target: VoiceTarget;
  expected: VoiceDraft;
};

export type VoiceOutcome = "right" | "intent_only" | "empty" | "wrong";

export type LangScore = {
  lang: VoiceLang;
  cases: number;
  speakers: number;
  intent: number;
  name: number;
  empty: number;
  wrong: number;
  wrongIds: string[];
};

export type VoiceGateRules = { minIntent: number; minCases: number; minSpeakers: number };
export const OM_GATE: VoiceGateRules = { minIntent: 0.8, minCases: 50, minSpeakers: 2 };

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const AUDIO_RE = /^[a-z0-9][a-z0-9_.-]{0,99}\.(webm|ogg|opus|wav|m4a|mp3)$/i;
const KINDS: VoiceKind[] = ["weighing", "repayment", "sale"];

const AUDIO_MIME: Record<string, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
};

export function audioMime(file: string): string {
  return AUDIO_MIME[file.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
}

const num = (v: unknown, lo: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo;
const str = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

function parseExpected(e: unknown): VoiceDraft | null {
  if (!e || typeof e !== "object") return null;
  const x = e as Record<string, unknown>;
  switch (x.kind) {
    case "weighing":
      return str(x.farmer) && num(x.kg, 0.1) && (x.pricePerKg === null || num(x.pricePerKg, 1))
        ? { kind: "weighing", farmer: x.farmer, kg: x.kg, pricePerKg: x.pricePerKg as number | null }
        : null;
    case "repayment":
      return str(x.customer) && num(x.amount, 1) && (x.method === "cash" || x.method === "telebirr")
        ? { kind: "repayment", customer: x.customer, amount: x.amount, method: x.method }
        : null;
    case "sale":
      return str(x.item) && num(x.qty, 1) && Number.isInteger(x.qty) && (x.price === null || num(x.price, 0.01)) &&
        (x.method === "cash" || x.method === "telebirr" || x.method === "credit")
        ? { kind: "sale", item: x.item, qty: x.qty, price: x.price as number | null, method: x.method }
        : null;
  }
  return null;
}

/** Checks one truth file; the first problem found is returned so a typo never scores silently. */
export function parseVoiceCase(json: unknown): { ok: true; c: VoiceCase } | { ok: false; problem: string } {
  if (!json || typeof json !== "object" || Array.isArray(json)) return { ok: false, problem: "not an object" };
  const o = json as Record<string, unknown>;
  if (typeof o.id !== "string" || !ID_RE.test(o.id)) return { ok: false, problem: "id" };
  if (o.lang !== "am" && o.lang !== "om" && o.lang !== "en") return { ok: false, problem: "lang" };
  if (typeof o.speaker !== "string" || !ID_RE.test(o.speaker) || o.speaker.length > 12) return { ok: false, problem: "speaker: a short code" };
  if (typeof o.audio !== "string" || !AUDIO_RE.test(o.audio) || o.audio.includes("..")) return { ok: false, problem: "audio" };
  const target = Array.isArray(o.target) ? o.target : null;
  if (!target || target.length === 0 || !target.every((k) => KINDS.includes(k as VoiceKind))) return { ok: false, problem: "target" };
  const expected = parseExpected(o.expected);
  if (!expected) return { ok: false, problem: "expected" };
  if (!target.includes(expected.kind)) return { ok: false, problem: "expected.kind not in target" };
  return { ok: true, c: { id: o.id, lang: o.lang, speaker: o.speaker, audio: o.audio, target: target as VoiceKind[], expected } };
}

function nameOf(d: VoiceDraft): string {
  return d.kind === "weighing" ? d.farmer : d.kind === "repayment" ? d.customer : d.item;
}

function alts(d: VoiceDraft): string[] {
  const alt = d.kind !== "sale" ? d.nameAlt : undefined;
  return alt ? [nameOf(d), alt] : [nameOf(d)];
}

/** Same money: same kind and every number and method equal. */
export function sameIntent(expected: VoiceDraft, got: VoiceDraft): boolean {
  if (expected.kind !== got.kind) return false;
  switch (expected.kind) {
    case "weighing": {
      const g = got as typeof expected;
      return g.kg === expected.kg && g.pricePerKg === expected.pricePerKg;
    }
    case "repayment": {
      const g = got as typeof expected;
      return g.amount === expected.amount && g.method === expected.method;
    }
    case "sale": {
      const g = got as typeof expected;
      return g.qty === expected.qty && g.price === expected.price && g.method === expected.method;
    }
  }
}

export function outcome(expected: VoiceDraft, got: VoiceDraft | null): VoiceOutcome {
  if (!got) return "empty";
  if (!sameIntent(expected, got)) return "wrong";
  const want = normalizeName(nameOf(expected));
  return alts(got).some((n) => normalizeName(n) === want) ? "right" : "intent_only";
}

/** Per language: `results` maps case id → the draft the path produced (null for none, absent = not run). */
export function scoreVoice(cases: VoiceCase[], results: Map<string, VoiceDraft | null>): LangScore[] {
  const langs = [...new Set(cases.map((c) => c.lang))].sort();
  return langs.map((lang) => {
    const mine = cases.filter((c) => c.lang === lang);
    const s: LangScore = { lang, cases: mine.length, speakers: new Set(mine.map((c) => c.speaker)).size, intent: 0, name: 0, empty: 0, wrong: 0, wrongIds: [] };
    for (const c of mine) {
      const o = outcome(c.expected, results.get(c.id) ?? null);
      if (o === "right" || o === "intent_only") s.intent++;
      if (o === "right") s.name++;
      if (o === "empty") s.empty++;
      if (o === "wrong") {
        s.wrong++;
        s.wrongIds.push(c.id);
      }
    }
    return s;
  });
}

export function voiceGate(s: LangScore, rules: VoiceGateRules = OM_GATE): { ship: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (s.cases < rules.minCases) reasons.push(`only ${s.cases} utterances, the gate needs ${rules.minCases}`);
  if (s.speakers < rules.minSpeakers) reasons.push(`only ${s.speakers} speaker(s), the gate needs ${rules.minSpeakers}`);
  const share = s.cases ? s.intent / s.cases : 0;
  if (share < rules.minIntent) reasons.push(`intent ${pct(share)} < ${pct(rules.minIntent)}`);
  return { ship: reasons.length === 0, reasons };
}

function pct(x: number): string {
  return `${(Math.floor(x * 1000) / 10).toFixed(1)}%`;
}

/** Plain-text table for one voice path, then a ship/hold line per language. Never prints names or audio. */
export function formatVoiceReport(path: string, scores: LangScore[], rules: VoiceGateRules = OM_GATE): string {
  const head = ["lang", "utterances", "speakers", "intent", "with name", "no draft", "wrong", "wrong ids"];
  const rows = scores.map((s) => [
    s.lang,
    String(s.cases),
    String(s.speakers),
    `${pct(s.cases ? s.intent / s.cases : 0)} (${s.intent})`,
    `${pct(s.cases ? s.name / s.cases : 0)} (${s.name})`,
    String(s.empty),
    String(s.wrong),
    s.wrongIds.join(",") || "-",
  ]);
  const widths = head.map((h, c) => Math.max(h.length, ...rows.map((r) => r[c].length)));
  const fmt = (r: string[]) => r.map((v, c) => v.padEnd(widths[c])).join("  ").trimEnd();
  const verdicts = scores.map((s) => {
    const v = voiceGate(s, rules);
    return `${path} ${s.lang}: ${v.ship ? "SHIP" : `HOLD — ${v.reasons.join("; ")}`}`;
  });
  return [`voice path: ${path}`, fmt(head), ...rows.map(fmt), "", ...verdicts].join("\n");
}
