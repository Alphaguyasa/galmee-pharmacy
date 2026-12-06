/**
 * The text of a supplier order, ready to copy into SMS or Telegram, in Amharic, Afaan Oromo or English.
 * Lines carry names and units already in the chosen language; quantities are written without decimals when whole.
 */
export type MessageLang = "am" | "om" | "en";
export type MessageLine = { name: string; qty: number; unit: string };

const HEAD: Record<MessageLang, { order: string; from: string; date: string; expected: string; thanks: string }> = {
  am: { order: "የትዕዛዝ ዝርዝር", from: "ከ", date: "ቀን", expected: "የሚጠበቅበት ቀን", thanks: "እናመሰግናለን።" },
  om: { order: "Ajaja", from: "Irraa", date: "Guyyaa", expected: "Guyyaa eegamu", thanks: "Galatoomaa." },
  en: { order: "Order", from: "From", date: "Date", expected: "Needed by", thanks: "Thank you." },
};

/** SMS bodies get long fast; past this the text is still complete but should go by Telegram. */
export const SMS_COMFORT_CHARS = 600;

export function formatMessageQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 1000) / 1000);
}

export function orderMessage(input: {
  lang: MessageLang;
  pharmacyName: string;
  supplierName: string;
  date: string;
  expected?: string | null;
  lines: MessageLine[];
  notes?: string | null;
}): string {
  const h = HEAD[input.lang];
  const out = [
    `${h.order}: ${input.supplierName.trim()}`,
    `${h.from}: ${input.pharmacyName.trim()}`,
    `${h.date}: ${input.date}`,
  ];
  if (input.expected) out.push(`${h.expected}: ${input.expected}`);
  out.push("");
  input.lines.forEach((l, i) => out.push(`${i + 1}. ${l.name.trim()} — ${formatMessageQty(l.qty)} ${l.unit}`.trimEnd()));
  const notes = input.notes?.trim();
  if (notes) out.push("", notes);
  out.push("", h.thanks);
  return out.join("\n");
}

/** 09.. / 07.. / +251.. / 251.. to +2519XXXXXXXX (or +2517...), else null. */
export function smsPhone(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/[^\d+]/g, "");
  const m = /^(?:\+?251|0)([79]\d{8})$/.exec(digits);
  return m ? `+251${m[1]}` : null;
}

export function smsHref(phone: string, text: string): string {
  return `sms:${phone}?body=${encodeURIComponent(text)}`;
}

export function telegramShareHref(text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(" ")}&text=${encodeURIComponent(text)}`;
}
