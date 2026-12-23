/**
 * Taking back a repayment that was written down by mistake (core table `repayment_voids`, function `repayment_void`):
 * 5000 typed for 500, the wrong customer, twice. Nothing is deleted: the credit book shows the payment and, right after
 * it, the line that takes it back, and the day's money no longer counts it.
 *
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged. The form is
 * `src/components/galmee/repayment-void-form.tsx`.
 */
import { type EthLang } from "./eth-calendar";

export type LedgerRef = { id: string; ref_table: string | null; ref_id: string | null };
export type VoidRow = { id: string; payment_id: string; reason: string; created_by_name: string | null; created_at: string };
export const VOID_COLUMNS = "id, payment_id, reason, created_by_name, created_at";

export type StatementMark =
  /** A repayment that counts: this payment can be taken back. */
  | { kind: "repayment"; paymentId: string }
  /** The repayment that was taken back, or the line that takes it back. */
  | { kind: "voided" | "correction"; reason: string; by: string | null; at: string };

/** What each line of the credit book is, by its id. Lines that have nothing to do with a repayment are left out. */
export function statementMarks(refs: readonly LedgerRef[], voids: readonly VoidRow[]): Map<string, StatementMark> {
  const byPayment = new Map(voids.map((v) => [v.payment_id, v]));
  const byId = new Map(voids.map((v) => [v.id, v]));
  const marks = new Map<string, StatementMark>();
  for (const r of refs) {
    if (!r.ref_id) continue;
    const v = r.ref_table === "payments" ? byPayment.get(r.ref_id) : r.ref_table === "repayment_voids" ? byId.get(r.ref_id) : undefined;
    if (v) marks.set(r.id, { kind: r.ref_table === "payments" ? "voided" : "correction", reason: v.reason, by: v.created_by_name, at: v.created_at });
    else if (r.ref_table === "payments") marks.set(r.id, { kind: "repayment", paymentId: r.ref_id });
  }
  return marks;
}

/** Whether a line belongs in what the customer is sent: a mistake and its correction cancel out and only confuse. */
export const countsForCustomer = (mark: StatementMark | undefined) => mark?.kind !== "voided" && mark?.kind !== "correction";

export type VoidProblem = "reason" | "notAllowed" | "already" | "notFound" | "readOnly" | "generic";
export type VoidResult = { ok: true } | { ok: false; problem: VoidProblem };

export function cleanReason(value: unknown): string | null {
  const s = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return s.length >= 3 && s.length <= 200 ? s : null;
}

/** The database's error text to a problem the form can say. */
export function voidProblem(message: string): VoidProblem {
  if (message.includes("reason_required")) return "reason";
  if (message.includes("not_allowed")) return "notAllowed";
  if (message.includes("already_voided")) return "already";
  if (message.includes("payment_not_found") || message.includes("not_a_repayment")) return "notFound";
  if (/\blocked\b/.test(message)) return "readOnly";
  return "generic";
}

type Words = {
  title: string; lead: string; otherDay: string; why: string; reasons: [string, string, string]; other: string; save: string; saving: string;
  correct: string; voided: string; correction: string; by: (name: string) => string; problems: Record<VoidProblem, string>;
};

const WORDS: Record<EthLang, Words> = {
  en: {
    title: "Take this payment back",
    lead: "For a payment that was written down by mistake. The customer owes this amount again. Then write down the right payment.",
    otherDay: "This payment is from another day. That day's report will no longer count it; what you counted when you closed the day stays.",
    why: "What was wrong?",
    reasons: ["Wrong amount", "Wrong customer", "Written down twice"],
    other: "Something else",
    save: "Take the payment back",
    saving: "Saving…",
    correct: "Written by mistake?",
    voided: "Payment, taken back",
    correction: "Payment taken back",
    by: (n) => `by ${n}`,
    problems: {
      reason: "Say what was wrong, in at least 3 letters.",
      notAllowed: "Only the owner or a manager can take a payment back.",
      already: "This payment was already taken back.",
      notFound: "This payment was not found. Go back and open the customer again.",
      readOnly: "Nothing can be written down now. See the subscription page.",
      generic: "Not saved. Check your connection and try again.",
    },
  },
  am: {
    title: "ይህን ክፍያ መልስ",
    lead: "በስህተት ለተመዘገበ ክፍያ ነው። ደንበኛው ይህን መጠን እንደገና ይከፍላል። ከዚያ ትክክለኛውን ክፍያ ይመዝግቡ።",
    otherDay: "ይህ ክፍያ የሌላ ቀን ነው። የዚያ ቀን ሪፖርት ከእንግዲህ አይቆጥረውም፤ ቀኑን ሲዘጉ የቆጠሩት ግን እንዳለ ይቆያል።",
    why: "ስህተቱ ምን ነበር?",
    reasons: ["የተሳሳተ መጠን", "የተሳሳተ ደንበኛ", "ሁለት ጊዜ ተመዝግቧል"],
    other: "ሌላ",
    save: "ክፍያውን መልስ",
    saving: "በማስቀመጥ ላይ…",
    correct: "በስህተት ተመዝግቧል?",
    voided: "ክፍያ፣ የተመለሰ",
    correction: "ክፍያው ተመልሷል",
    by: (n) => `በ${n}`,
    problems: {
      reason: "ስህተቱ ምን እንደነበር ቢያንስ በ3 ፊደል ይጻፉ።",
      notAllowed: "ክፍያ መመለስ የሚችሉት ባለቤቱ ወይም ሥራ አስኪያጁ ብቻ ናቸው።",
      already: "ይህ ክፍያ ቀድሞ ተመልሷል።",
      notFound: "ይህ ክፍያ አልተገኘም። ተመልሰው ደንበኛውን እንደገና ይክፈቱ።",
      readOnly: "አሁን ምንም መመዝገብ አይቻልም። የደንበኝነት ገጹን ይመልከቱ።",
      generic: "አልተቀመጠም። ግንኙነትዎን አይተው እንደገና ይሞክሩ።",
    },
  },
  om: {
    title: "Kaffaltii kana deebisi",
    lead: "Kaffaltii dogoggoraan galmaa'eef. Maamilichi hanga kana ammas ni kaffala. Sana booda kaffaltii sirrii galmeessi.",
    otherDay: "Kaffaltiin kun kan guyyaa biraati. Gabaasni guyyaa sanaa kana booda isa hin lakkaa'u; wanti guyyaa cufte lakkoofte garuu akkuma jirutti hafa.",
    why: "Dogoggorri maal ture?",
    reasons: ["Hanga dogoggoraa", "Maamila dogoggoraa", "Yeroo lama galmaa'e"],
    other: "Kan biraa",
    save: "Kaffaltii deebisi",
    saving: "Olkaa'aa jira…",
    correct: "Dogoggoraan galmaa'ee?",
    voided: "Kaffaltii, kan deebi'e",
    correction: "Kaffaltiin deebi'eera",
    by: (n) => `kan deebise: ${n}`,
    problems: {
      reason: "Dogoggorri maal akka ture yoo xiqqaate qubee 3n barreessi.",
      notAllowed: "Kaffaltii deebisuu kan danda'u abbaa qabeenyaa ykn hoji-geggeessaa qofa.",
      already: "Kaffaltiin kun duraan deebi'eera.",
      notFound: "Kaffaltiin kun hin argamne. Deebi'ii maamilicha irra deebi'ii bani.",
      readOnly: "Amma wanti galmaa'uu danda'u hin jiru. Fuula maamilummaa ilaali.",
      generic: "Hin olkaa'amne. Quunnamtii kee ilaalii irra deebi'ii yaali.",
    },
  },
};

export const voidStrings = (lang: string): Words => WORDS[lang as EthLang] ?? WORDS.en;
