/**
 * Re-auth for sensitive actions (price change, staff roles, reversals, full export): the password
 * is asked again when it was last typed more than REAUTH_WINDOW_SECONDS ago. The proof is the
 * session token's own `amr` claim (authentication method + time, signed by Supabase Auth and
 * kept across token refreshes), so nothing extra is stored and the client cannot fake it.
 * Without a timestamp in the claim the answer is "not recent" (fail closed).
 */

export const REAUTH_WINDOW_SECONDS = 15 * 60;

type AmrEntry = { method?: unknown; timestamp?: unknown };

/** Newest authentication time (unix seconds) in the token's `amr` claim, or null. */
export function lastAuthAt(claims: { amr?: unknown } | null | undefined): number | null {
  const amr = claims?.amr;
  if (!Array.isArray(amr)) return null;
  let newest: number | null = null;
  for (const entry of amr as AmrEntry[]) {
    if (!entry || typeof entry !== "object") continue;
    const ts = typeof entry.timestamp === "number" ? entry.timestamp : Number(entry.timestamp);
    if (Number.isFinite(ts) && ts > 0 && (newest === null || ts > newest)) newest = ts;
  }
  return newest;
}

/** True when the password (or another sign-in method) was used within the window. A clock a little ahead is tolerated. */
export function isRecentAuth(claims: { amr?: unknown } | null | undefined, nowSeconds: number, windowSeconds = REAUTH_WINDOW_SECONDS): boolean {
  const at = lastAuthAt(claims);
  if (at === null) return false;
  return nowSeconds - at <= windowSeconds && at - nowSeconds <= 300;
}

export type ReauthStrings = {
  title: string;
  why: string;
  password: string;
  confirm: string;
  checking: string;
  cancel: string;
  close: string;
  wrong: string;
  generic: string;
};

const STRINGS: Record<"en" | "am" | "om", ReauthStrings> = {
  en: {
    title: "Type your password again",
    why: "This change needs your password once more, because it was last typed more than 15 minutes ago.",
    password: "Password",
    confirm: "Continue",
    checking: "Checking…",
    cancel: "Cancel",
    close: "Close",
    wrong: "That password is not right.",
    generic: "Could not check the password. Try again.",
  },
  am: {
    title: "የይለፍ ቃልዎን እንደገና ያስገቡ",
    why: "የይለፍ ቃሉ ከ15 ደቂቃ በፊት ስለገባ፣ ይህ ለውጥ የይለፍ ቃልዎን አንድ ጊዜ እንደገና ይፈልጋል።",
    password: "የይለፍ ቃል",
    confirm: "ቀጥል",
    checking: "በማረጋገጥ ላይ…",
    cancel: "ተው",
    close: "ዝጋ",
    wrong: "የይለፍ ቃሉ ትክክል አይደለም።",
    generic: "የይለፍ ቃሉን ማረጋገጥ አልተቻለም። እንደገና ይሞክሩ።",
  },
  om: {
    title: "Jecha icciitii irra deebi'ii galchi",
    why: "Jechi icciitii daqiiqaa 15 dura waan galfameef, jijjiiramni kun jecha icciitii keessan yeroo tokko irra deebi'ee barbaada.",
    password: "Jecha icciitii",
    confirm: "Itti fufi",
    checking: "Mirkaneessaa jira…",
    cancel: "Dhiisi",
    close: "Cufi",
    wrong: "Jechi icciitii sun sirrii miti.",
    generic: "Jecha icciitii mirkaneessuun hin danda'amne. Irra deebi'ii yaali.",
  },
};

export function reauthStrings(lang: string): ReauthStrings {
  return STRINGS[lang === "am" || lang === "om" ? lang : "en"];
}
