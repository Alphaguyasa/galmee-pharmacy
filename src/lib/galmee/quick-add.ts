/**
 * Galmee kit: opening-balance quick-add loop (name → phone → balance → next). Used on the first day with a new
 * business to copy the old credit notebook in fast: three fields, Enter moves on, the next entry can start while
 * the previous one is still saving. Each entry carries its own client_ref, so a retry never posts twice.
 * The app supplies the save call (its own credit RPC); this file is the pure part.
 */
import type { EthLang } from "./eth-calendar";
import { parseAmount, parsePhone } from "./notebook-extract";

export const QUICK_ADD_MAX_NAME = 80;

export type QuickAddDraft = { name: string; phone: string; balance: string };
export type QuickAddEntry = { name: string; phone: string | null; amountSantim: number };
export type QuickAddField = keyof QuickAddDraft;
export type QuickAddErrors = Partial<Record<QuickAddField, "required" | "invalid">>;

export type QuickAddSaveResult = { ok: true } | { ok: false; code: "duplicate_name" | "phone_of_other" | "not_allowed" | "offline" | "generic"; /** Whose phone it is already. */ who?: string };

export type QuickAddRow = {
  ref: string;
  entry: QuickAddEntry;
  state: "saving" | "saved" | "failed";
  code?: Exclude<QuickAddSaveResult, { ok: true }>["code"];
  who?: string;
};

export const EMPTY_DRAFT: QuickAddDraft = { name: "", phone: "", balance: "" };

function cleanName(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, QUICK_ADD_MAX_NAME);
}

/** Checks one entry. Name and balance are required; the phone is optional but must be an Ethiopian mobile number. */
export function validateQuickAdd(draft: QuickAddDraft): { ok: true; entry: QuickAddEntry } | { ok: false; errors: QuickAddErrors } {
  const errors: QuickAddErrors = {};
  const name = cleanName(draft.name);
  if (!name) errors.name = "required";
  const phone = parsePhone(draft.phone);
  if (phone.unreadable) errors.phone = "invalid";
  let amount: number | null = null;
  if (!draft.balance.trim()) errors.balance = "required";
  else {
    amount = parseAmount(draft.balance, "customer_balances");
    if (amount == null) errors.balance = "invalid";
  }
  if (Object.keys(errors).length > 0 || amount == null) return { ok: false, errors };
  return { ok: true, entry: { name, phone: phone.phone, amountSantim: amount } };
}

/** The field to put the cursor in after a failed check (the first one with a problem). */
export function firstErrorField(errors: QuickAddErrors): QuickAddField | null {
  return (["name", "phone", "balance"] as const).find((f) => errors[f]) ?? null;
}

/** Where Enter goes from each field; null means "save this entry". */
export function nextField(field: QuickAddField): QuickAddField | null {
  return field === "name" ? "phone" : field === "phone" ? "balance" : null;
}

export function newClientRef(): string {
  return `qa-${crypto.randomUUID()}`;
}

/** Newest first, so the entry just typed is the one in view. */
export function addRow(rows: QuickAddRow[], ref: string, entry: QuickAddEntry): QuickAddRow[] {
  return [{ ref, entry, state: "saving" }, ...rows.filter((r) => r.ref !== ref)];
}

export function settleRow(rows: QuickAddRow[], ref: string, result: QuickAddSaveResult): QuickAddRow[] {
  return rows.map((r) =>
    r.ref !== ref ? r : result.ok ? { ref, entry: r.entry, state: "saved" } : { ref, entry: r.entry, state: "failed", code: result.code, ...(result.who ? { who: result.who } : {}) },
  );
}

/** Marks a failed row as saving again (same client_ref, so the database cannot post it twice). */
export function retryRow(rows: QuickAddRow[], ref: string): QuickAddRow[] {
  return rows.map((r) => (r.ref === ref && r.state === "failed" ? { ref, entry: r.entry, state: "saving" } : r));
}

/** Takes a row out of the list (to correct it in the form). */
export function removeRow(rows: QuickAddRow[], ref: string): QuickAddRow[] {
  return rows.filter((r) => r.ref !== ref);
}

/** Puts an entry back into the form, e.g. to add the phone that tells two customers with one name apart. */
export function draftFromEntry(entry: QuickAddEntry): QuickAddDraft {
  const whole = Math.trunc(entry.amountSantim / 100);
  const cents = entry.amountSantim % 100;
  return {
    name: entry.name,
    phone: entry.phone ? `0${entry.phone.slice(3)}` : "",
    balance: cents ? `${whole}.${String(cents).padStart(2, "0")}` : String(whole),
  };
}

/** True when this name was already entered in this sitting (a gentle "same name?" hint, not a block). */
export function nameSeen(rows: QuickAddRow[], name: string): boolean {
  const n = cleanName(name).toLocaleLowerCase();
  return n.length > 0 && rows.some((r) => r.state !== "failed" && r.entry.name.toLocaleLowerCase() === n);
}

export function quickAddTotals(rows: QuickAddRow[]): { saved: number; savedSantim: number; saving: number; failed: number } {
  let saved = 0;
  let savedSantim = 0;
  let saving = 0;
  let failed = 0;
  for (const r of rows) {
    if (r.state === "saved") {
      saved += 1;
      savedSantim += r.entry.amountSantim;
    } else if (r.state === "saving") saving += 1;
    else failed += 1;
  }
  return { saved, savedSantim, saving, failed };
}

type Strings = {
  title: string;
  intro: string;
  name: string;
  phone: string;
  phoneHint: string;
  balance: string;
  unit: string;
  save: string;
  required: string;
  invalidPhone: string;
  invalidBalance: string;
  sameName: string;
  saving: string;
  saved: string;
  retry: string;
  addPhone: string;
  correct: string;
  failed: Record<Exclude<QuickAddRow["code"], undefined>, string>;
  totals: (saved: number, amount: string) => string;
  pending: (n: number) => string;
  listLabel: string;
};

export const QUICK_ADD_STRINGS: Record<EthLang, Strings> = {
  en: {
    title: "Add balances from the old book",
    intro: "Name, phone, what they owe, then Enter. The next one starts right away.",
    name: "Customer name",
    phone: "Phone (optional)",
    phoneHint: "09… or 07…",
    balance: "Owes",
    unit: "birr",
    save: "Save and next",
    required: "Needed",
    invalidPhone: "Not a mobile number (09… or 07…)",
    invalidBalance: "Write the amount, e.g. 1,250 or 1250.50",
    sameName: "This name is already in the list. Save anyway if it is another person.",
    saving: "Saving…",
    saved: "Saved",
    retry: "Try again",
    addPhone: "Add phone",
    correct: "Correct",
    failed: {
      duplicate_name: "Two customers have this name. Add the phone number.",
      phone_of_other: "This phone is already written for somebody else. The same shop? Then write the name the same way. Another one? Another phone, or none.",
      not_allowed: "Only the owner or a manager can add balances.",
      offline: "No connection.",
      generic: "Not saved.",
    },
    totals: (n, a) => `${n} saved · ${a} in total`,
    pending: (n) => `${n} still saving`,
    listLabel: "Entered now",
  },
  am: {
    title: "ከድሮው ደብተር ዕዳዎችን ያስገቡ",
    intro: "ስም፣ ስልክ፣ ያለበትን ዕዳ ጽፈው Enter ይጫኑ። ቀጣዩ ወዲያው ይጀምራል።",
    name: "የደንበኛ ስም",
    phone: "ስልክ (ካለ)",
    phoneHint: "09… ወይም 07…",
    balance: "ያለበት ዕዳ",
    unit: "ብር",
    save: "አስቀምጥና ቀጥል",
    required: "ያስፈልጋል",
    invalidPhone: "የሞባይል ቁጥር አይደለም (09… ወይም 07…)",
    invalidBalance: "መጠኑን ይጻፉ፣ ለምሳሌ 1,250 ወይም 1250.50",
    sameName: "ይህ ስም ዝርዝሩ ውስጥ አለ። ሌላ ሰው ከሆነ እንደዚያው ያስቀምጡ።",
    saving: "እየተቀመጠ ነው…",
    saved: "ተቀምጧል",
    retry: "እንደገና ሞክር",
    addPhone: "ስልክ ጨምር",
    correct: "አስተካክል",
    failed: {
      duplicate_name: "ይህ ስም ያላቸው ሁለት ደንበኞች አሉ። ስልክ ቁጥር ይጨምሩ።",
      phone_of_other: "ይህ ስልክ በሌላ ሰው ስም ተመዝግቧል። ያው ደንበኛ ከሆነ ስሙን ልክ እንደዚያው ይጻፉ። ሌላ ከሆነ ሌላ ስልክ ይስጡ ወይም ባዶ ይተዉት።",
      not_allowed: "ዕዳ ማስገባት የሚችለው ባለቤቱ ወይም ሥራ አስኪያጁ ብቻ ነው።",
      offline: "ግንኙነት የለም።",
      generic: "አልተቀመጠም።",
    },
    totals: (n, a) => `${n} ተቀምጠዋል · በድምሩ ${a}`,
    pending: (n) => `${n} ገና እየተቀመጡ ነው`,
    listLabel: "አሁን የገቡ",
  },
  om: {
    title: "Liqii kitaaba durii galchi",
    intro: "Maqaa, bilbila, liqii qabu barreessiitii Enter tuqi. Kan itti aanu battaluma jalqaba.",
    name: "Maqaa maamilaa",
    phone: "Bilbila (yoo jiraate)",
    phoneHint: "09… ykn 07…",
    balance: "Liqii qabu",
    unit: "qarshii",
    save: "Kuusi itti fufi",
    required: "Barbaachisaa dha",
    invalidPhone: "Lakkoofsa moobaayilaa miti (09… ykn 07…)",
    invalidBalance: "Hanga barreessi, fkn 1,250 ykn 1250.50",
    sameName: "Maqaan kun tarree keessa jira. Nama biraa yoo ta'e akkuma jirutti kuusi.",
    saving: "Kuufamaa jira…",
    saved: "Kuufameera",
    retry: "Irra deebi'i",
    addPhone: "Bilbila dabali",
    correct: "Sirreessi",
    failed: {
      duplicate_name: "Maamiltoota lama maqaa kana qabu. Lakkoofsa bilbilaa dabali.",
      phone_of_other: "Bilbilli kun duraan maqaa nama biraatiin galmaa'eera. Maamila sanuma yoo ta'e maqaa akkuma sanatti barreessaa. Kan biraa yoo ta'e bilbila biraa kennaa ykn duwwaa dhiisaa.",
      not_allowed: "Liqii kan galchu abbaa qabeenyaa ykn hoggantaa qofa.",
      offline: "Walqunnamtiin hin jiru.",
      generic: "Hin kuufamne.",
    },
    totals: (n, a) => `${n} kuufaman · walumaagalatti ${a}`,
    pending: (n) => `${n} ammallee kuufamaa jiru`,
    listLabel: "Amma kan galan",
  },
};
