/**
 * Spoken numbers in Amharic, as a speech-to-text service writes them: "ሁለት መቶ" (200), "አስራ አምስት" (15),
 * "ሁለት ሺ አምስት መቶ" (2,500), "መቶ ሃምሳ" (150), "ሰባ" (70), "ግማሽ" (0.5), plus plain digits ("200", "1,250", "2.5")
 * and Ethiopic numerals (፪፻ = 200). Used by the voice counter's text path; nothing here guesses: a word that is
 * not a number ends the number.
 *
 * Words may carry the prepositions ለ (to/for), በ (at/for), ከ (from) and እስከ in front ("በሰባ" = "for seventy"),
 * and spellings vary (ሶስት/ሦስት, አስር/አሥር, ሃያ/ሀያ, ስልሳ/ስድሳ, ሺ/ሺህ): all accepted.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */

const UNITS: Record<string, number> = {
  ዜሮ: 0, አንድ: 1, ሁለት: 2, ሶስት: 3, ሦስት: 3, አራት: 4, አምስት: 5, ስድስት: 6, ሰባት: 7, ስምንት: 8, ዘጠኝ: 9,
};
const TENS: Record<string, number> = {
  አስር: 10, አሥር: 10, ሃያ: 20, ሀያ: 20, ሰላሳ: 30, ሠላሳ: 30, አርባ: 40, ሃምሳ: 50, ሀምሳ: 50, ስልሳ: 60, ስድሳ: 60,
  ሰባ: 70, ሰማንያ: 80, ዘጠና: 90,
};
// "አስራ አምስት" = 10 + 5: the "teen" joiner (also written ዓሥራ / አሥራ).
const TEEN = new Set(["አስራ", "አሥራ", "ዓሥራ", "አስር"]);
const HUNDRED = new Set(["መቶ"]);
const THOUSAND = new Set(["ሺ", "ሺህ", "ሽህ"]);
const HALF = new Set(["ግማሽ"]);
const PREFIXES = ["እስከ", "ለ", "በ", "ከ"];

const ETHIOPIC_DIGITS: Record<string, number> = {
  "፩": 1, "፪": 2, "፫": 3, "፬": 4, "፭": 5, "፮": 6, "፯": 7, "፰": 8, "፱": 9,
  "፲": 10, "፳": 20, "፴": 30, "፵": 40, "፶": 50, "፷": 60, "፸": 70, "፹": 80, "፺": 90,
};

/** ፪፻፶ → 250, ፲፭ → 15, ፻ → 100, ፼ → 10000. Null when the text is not only Ethiopic numerals. */
export function ethiopicNumeral(s: string): number | null {
  if (!/^[፩-፼]+$/.test(s)) return null;
  let total = 0;
  let group = 0; // the part below the current ፼
  let small = 0; // the part below the current ፻
  for (const ch of s) {
    if (ch === "፻") {
      group += (small || 1) * 100;
      small = 0;
    } else if (ch === "፼") {
      total += (group + small || 1) * 10000;
      group = 0;
      small = 0;
    } else small += ETHIOPIC_DIGITS[ch] ?? 0;
  }
  return total + group + small;
}

function stripPrefix(w: string): string {
  for (const p of PREFIXES) {
    if (w.startsWith(p) && w.length > p.length) {
      const rest = w.slice(p.length);
      if (isNumberWord(rest)) return rest;
    }
  }
  return w;
}

function isNumberWord(w: string): boolean {
  return w in UNITS || w in TENS || TEEN.has(w) || HUNDRED.has(w) || THOUSAND.has(w) || HALF.has(w) || digitValue(w) !== null;
}

function digitValue(w: string): number | null {
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(w) || /^\d+(\.\d+)?$/.test(w)) return Number(w.replace(/,/g, ""));
  return ethiopicNumeral(w);
}

export type NumberSpan = { value: number; start: number; end: number };

/**
 * Reads one number starting at token `i` (prefix allowed on the first word). Returns the value and the index
 * after the last token used, or null when token `i` does not start a number.
 */
export function readNumber(tokens: string[], i: number): NumberSpan | null {
  if (i >= tokens.length) return null;
  const first = stripPrefix(tokens[i]);
  if (!isNumberWord(first)) return null;
  const d = digitValue(first);
  if (d !== null) return { value: d, start: i, end: i + 1 };

  let total = 0; // thousands already closed
  let current = 0; // below a thousand
  let j = i;
  let used = false;
  while (j < tokens.length) {
    const w = j === i ? first : tokens[j];
    if (w in UNITS) current += UNITS[w];
    else if (TEEN.has(w) && j + 1 < tokens.length && tokens[j + 1] in UNITS && w !== "አስር") current += 10;
    else if (w in TENS) current += TENS[w];
    else if (HUNDRED.has(w)) current = (current || 1) * 100;
    else if (THOUSAND.has(w)) {
      total += (current || 1) * 1000;
      current = 0;
    } else if (HALF.has(w)) {
      // "ግማሽ" alone = 0.5; "ሁለት ተኩል"-style halves are not used by counters.
      current += 0.5;
    } else break;
    used = true;
    j++;
  }
  return used ? { value: total + current, start: i, end: j } : null;
}

/** Splits a transcript into words (Ethiopic punctuation and commas between words removed, digit groups kept). */
export function tokenize(text: string): string[] {
  return text
    .replace(/[።፣፤፥፦፧?!;:"“”()]/g, " ")
    .replace(/,(?!\d{3})/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** All numbers in a transcript, in order. */
export function numbersIn(text: string): NumberSpan[] {
  const t = tokenize(text);
  const out: NumberSpan[] = [];
  for (let i = 0; i < t.length; ) {
    const n = readNumber(t, i);
    if (n) {
      out.push(n);
      i = n.end;
    } else i++;
  }
  return out;
}
