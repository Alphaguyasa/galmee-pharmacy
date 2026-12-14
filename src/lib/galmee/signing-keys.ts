/**
 * The business's receipt-signing keys (M7, core_sign_01) for the owner's "Receipt key" card and
 * the key-compromise drill: replace the key (the key job makes a new one within minutes; receipts
 * signed before still check out) or revoke it (a lost or leaked key: every receipt it signed then
 * shows "revoked" on the verify page). Pure helpers + am/om/en strings, copyable as is.
 */

export type SigningKeyStatus = "active" | "retired" | "revoked";

export type SigningKeyRow = {
  key_id: string;
  status: SigningKeyStatus;
  created_at: string;
  retired_at: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
  rotate_requested_at: string | null;
};

const ORDER: Record<SigningKeyStatus, number> = { active: 0, retired: 1, revoked: 2 };

/** Active first, then retired, then revoked; newest first inside each. */
export function sortSigningKeys(rows: readonly SigningKeyRow[]): SigningKeyRow[] {
  return [...rows].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.created_at.localeCompare(a.created_at));
}

/** What the card says about the business's key right now. */
export function keyState(rows: readonly SigningKeyRow[]): "none" | "active" | "replacing" {
  const active = rows.find((r) => r.status === "active");
  if (!active) return "none";
  return active.rotate_requested_at ? "replacing" : "active";
}

/** A reason is optional, at most 200 characters, trimmed (as the database stores it). */
export function cleanReason(reason: string): string {
  return reason.trim().replace(/\s+/g, " ").slice(0, 200);
}

export type SigningKeyStrings = {
  title: string;
  intro: string;
  none: string;
  replacing: string;
  status: Record<SigningKeyStatus, string>;
  made: (date: string) => string;
  revokedOn: (date: string) => string;
  replace: string;
  replaceConfirm: string;
  replaceYes: string;
  replaced: string;
  revoke: string;
  revokeConfirm: (keyId: string) => string;
  reason: string;
  revokeYes: string;
  revoked: string;
  cancel: string;
  close: string;
  error: string;
  notAllowed: string;
};

const EN: SigningKeyStrings = {
  title: "Receipt signing key",
  intro: "Receipts carry a code signed with this key, so anyone can check a receipt is really yours.",
  none: "No key yet. A key is made within a few minutes once signed receipts are switched on.",
  replacing: "A new key is being made. Receipts signed before still check out.",
  status: { active: "In use", retired: "Replaced", revoked: "Revoked" },
  made: (d) => `Made ${d}`,
  revokedOn: (d) => `Revoked ${d}`,
  replace: "Replace key",
  replaceConfirm: "Make a new key now? Receipts printed before still check out. Use this for a planned change.",
  replaceYes: "Yes, replace",
  replaced: "A new key will be ready within a few minutes.",
  revoke: "Revoke",
  revokeConfirm: (id) => `Revoke key ${id}? Every receipt signed with it will show "revoked" when checked. Use this only if the key may be in someone else's hands.`,
  reason: "Reason (optional)",
  revokeYes: "Yes, revoke",
  revoked: "Key revoked. A new key is made within a few minutes.",
  cancel: "Cancel",
  close: "Close",
  error: "That did not work. Try again.",
  notAllowed: "Only the owner can change the receipt key.",
};

const AM: SigningKeyStrings = {
  title: "የደረሰኝ ፊርማ ቁልፍ",
  intro: "ደረሰኞች በዚህ ቁልፍ የተፈረመ ኮድ ይይዛሉ፤ ማንም ሰው ደረሰኙ በእርግጥ የእርስዎ መሆኑን ማረጋገጥ ይችላል።",
  none: "ገና ቁልፍ የለም። የተፈረሙ ደረሰኞች ሲከፈቱ በጥቂት ደቂቃዎች ውስጥ ቁልፍ ይሠራል።",
  replacing: "አዲስ ቁልፍ እየተሠራ ነው። ቀድመው የተፈረሙ ደረሰኞች አሁንም ይረጋገጣሉ።",
  status: { active: "በሥራ ላይ", retired: "ተተክቷል", revoked: "ተሰርዟል" },
  made: (d) => `የተሠራው ${d}`,
  revokedOn: (d) => `የተሰረዘው ${d}`,
  replace: "ቁልፉን ቀይር",
  replaceConfirm: "አሁን አዲስ ቁልፍ ይሠራ? ቀድመው የታተሙ ደረሰኞች አሁንም ይረጋገጣሉ። ይህን ለመደበኛ ለውጥ ይጠቀሙ።",
  replaceYes: "አዎ፣ ቀይር",
  replaced: "አዲስ ቁልፍ በጥቂት ደቂቃዎች ውስጥ ዝግጁ ይሆናል።",
  revoke: "ሰርዝ",
  revokeConfirm: (id) => `ቁልፍ ${id} ይሰረዝ? በእሱ የተፈረመ እያንዳንዱ ደረሰኝ ሲረጋገጥ "ተሰርዟል" ያሳያል። ቁልፉ በሌላ ሰው እጅ ሊሆን ከቻለ ብቻ ይጠቀሙ።`,
  reason: "ምክንያት (አማራጭ)",
  revokeYes: "አዎ፣ ሰርዝ",
  revoked: "ቁልፉ ተሰርዟል። አዲስ ቁልፍ በጥቂት ደቂቃዎች ውስጥ ይሠራል።",
  cancel: "ተው",
  close: "ዝጋ",
  error: "አልተሳካም። እንደገና ይሞክሩ።",
  notAllowed: "የደረሰኝ ቁልፉን መቀየር የሚችለው ባለቤቱ ብቻ ነው።",
};

const OM: SigningKeyStrings = {
  title: "Furtuu mallattoo nagahee",
  intro: "Nagaheen koodii furtuu kanaan mallatteeffame qaba; namni kamiyyuu nagaheen kun dhugumaan kan keessan ta'uu mirkaneessuu danda'a.",
  none: "Ammallee furtuun hin jiru. Nagaheen mallatteeffame yeroo banamu daqiiqaa muraasa keessatti furtuun ni hojjetama.",
  replacing: "Furtuun haaraan hojjetamaa jira. Nagaheen duraan mallatteeffaman ammallee ni mirkanaa'u.",
  status: { active: "Hojii irra", retired: "Bakka buufame", revoked: "Haqame" },
  made: (d) => `Kan hojjetame ${d}`,
  revokedOn: (d) => `Kan haqame ${d}`,
  replace: "Furtuu jijjiiri",
  replaceConfirm: "Amma furtuun haaraan haa hojjetamu? Nagaheen duraan maxxanfaman ammallee ni mirkanaa'u. Jijjiirama idilee irratti fayyadami.",
  replaceYes: "Eeyyee, jijjiiri",
  replaced: "Furtuun haaraan daqiiqaa muraasa keessatti qophaa'a.",
  revoke: "Haqi",
  revokeConfirm: (id) => `Furtuun ${id} haa haqamu? Nagaheen isaan mallatteeffame hundi yeroo mirkanaa'u "haqame" agarsiisa. Kana kan fayyadamtu yoo furtuun harka nama biraa seenuu danda'e qofa.`,
  reason: "Sababa (filannoo)",
  revokeYes: "Eeyyee, haqi",
  revoked: "Furtuun haqameera. Furtuun haaraan daqiiqaa muraasa keessatti ni hojjetama.",
  cancel: "Dhiisi",
  close: "Cufi",
  error: "Hin milkoofne. Irra deebi'ii yaali.",
  notAllowed: "Furtuu nagahee jijjiiruu kan danda'u abbaa qabeenyaa qofa.",
};

export function signingKeyStrings(lang: string): SigningKeyStrings {
  return lang === "am" ? AM : lang === "om" ? OM : EN;
}
