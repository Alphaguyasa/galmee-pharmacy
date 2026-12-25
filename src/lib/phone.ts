/** The two ways one Ethiopian number is written: 0911234567 and +251911234567. Anything else comes back as it is. */
export function phoneForms(phone: string): string[] {
  const m = /^(?:\+251|0)([1-9]\d{8})$/.exec(phone.replace(/[\s-]/g, ""));
  return m ? [`0${m[1]}`, `+251${m[1]}`] : [phone];
}

/** What to look for in stored numbers when someone types one: without its 0 or +251, so both ways of writing are found. Null for text. */
export function phoneSearch(term: string): string | null {
  const digits = term.replace(/[\s-]/g, "");
  if (!/^\+?\d{3,}$/.test(digits)) return null;
  return digits.replace(/^(\+?251|0)/, "") || null;
}
