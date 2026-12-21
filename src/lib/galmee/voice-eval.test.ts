import { describe, expect, it } from "vitest";
import { audioMime, formatVoiceReport, outcome, parseVoiceCase, scoreVoice, voiceGate, type VoiceCase } from "./voice-eval";
import type { VoiceDraft } from "./voice-intent";

// Made-up cases for testing the scorer only; a real test set lives outside the repo.
const weigh: VoiceDraft = { kind: "weighing", farmer: "Gammachuu", kg: 12.5, pricePerKg: 85 };
const repay: VoiceDraft = { kind: "repayment", customer: "Caaltuu", amount: 500, method: "telebirr" };
const sale: VoiceDraft = { kind: "sale", item: "Paracetamol", qty: 2, price: null, method: "cash" };

describe("outcome", () => {
  it("right, intent only, empty, wrong", () => {
    expect(outcome(weigh, { ...weigh, farmer: "gammachuu." })).toBe("right");
    expect(outcome(weigh, { ...weigh, farmer: "Gemechu" })).toBe("intent_only");
    expect(outcome(weigh, { ...weigh, farmer: "Gemechu", nameAlt: "Gammachuu" })).toBe("right");
    expect(outcome(weigh, null)).toBe("empty");
    expect(outcome(weigh, { ...weigh, kg: 125 })).toBe("wrong");
    expect(outcome(weigh, { ...weigh, pricePerKg: null })).toBe("wrong");
    expect(outcome(repay, { ...repay, method: "cash" })).toBe("wrong");
    expect(outcome(sale, { ...sale, qty: 3 })).toBe("wrong");
    expect(outcome(sale, { kind: "repayment", customer: "Paracetamol", amount: 2, method: "cash" })).toBe("wrong");
  });
});

function cases(n: number, lang: "om" | "am", speakers: string[]): VoiceCase[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${lang}${i}`,
    lang,
    speaker: speakers[i % speakers.length],
    audio: `${lang}${i}.webm`,
    target: ["weighing", "repayment"],
    expected: i % 2 ? weigh : repay,
  }));
}

describe("gate", () => {
  it("ships Oromo at 80 % intent with 50 utterances from 2 speakers, holds below", () => {
    const set = cases(50, "om", ["s1", "s2"]);
    const results = new Map<string, VoiceDraft | null>(set.map((c, i) => [c.id, i < 40 ? c.expected : null]));
    const [om] = scoreVoice(set, results);
    expect(om).toMatchObject({ lang: "om", cases: 50, speakers: 2, intent: 40, empty: 10, wrong: 0 });
    expect(voiceGate(om).ship).toBe(true);

    results.set("om0", { ...repay, amount: 50 });
    const [held] = scoreVoice(set, results);
    expect(held.wrongIds).toEqual(["om0"]);
    expect(voiceGate(held)).toEqual({ ship: false, reasons: ["intent 78.0% < 80.0%"] });
  });

  it("holds with too few utterances or one speaker, even when all are right", () => {
    const one = cases(60, "om", ["s1"]);
    const [s] = scoreVoice(one, new Map(one.map((c) => [c.id, c.expected])));
    expect(voiceGate(s).reasons).toEqual(["only 1 speaker(s), the gate needs 2"]);
    const few = cases(10, "om", ["s1", "s2"]);
    const [f] = scoreVoice(few, new Map(few.map((c) => [c.id, c.expected])));
    expect(voiceGate(f).reasons).toEqual(["only 10 utterances, the gate needs 50"]);
  });

  it("scores each language apart; a case never run counts as no draft", () => {
    const set = [...cases(4, "am", ["a"]), ...cases(4, "om", ["b"])];
    const scores = scoreVoice(set, new Map(set.filter((c) => c.lang === "am").map((c) => [c.id, c.expected])));
    expect(scores.map((s) => [s.lang, s.intent, s.empty])).toEqual([["am", 4, 0], ["om", 0, 4]]);
    const report = formatVoiceReport("gemini", scores);
    expect(report).toContain("gemini om: HOLD");
    expect(report).not.toContain("Gammachuu");
    expect(report).not.toContain("Caaltuu");
  });
});

describe("parseVoiceCase", () => {
  const good = { id: "om1", lang: "om", speaker: "s1", audio: "om1.webm", target: ["weighing"], expected: weigh };
  it("accepts a good truth file", () => {
    expect(parseVoiceCase(good).ok).toBe(true);
    expect(audioMime("x.opus")).toBe("audio/ogg");
  });
  it.each([
    [{ ...good, lang: "ti" }, "lang"],
    [{ ...good, speaker: "Full Name Of Someone" }, "speaker"],
    [{ ...good, audio: "../x.webm" }, "audio"],
    [{ ...good, audio: "x.txt" }, "audio"],
    [{ ...good, target: ["refund"] }, "target"],
    [{ ...good, expected: { ...weigh, kg: 0 } }, "expected"],
    [{ ...good, expected: { ...repay, method: "credit" } }, "expected"],
    [{ ...good, expected: repay }, "expected.kind not in target"],
  ])("refuses a bad one (%#)", (json, problem) => {
    const r = parseVoiceCase(json);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problem).toBe(problem === "speaker" ? "speaker: a short code" : problem);
  });
});
