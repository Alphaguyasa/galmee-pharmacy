"use client";

import { SigningKeysCard } from "@/components/galmee/signing-keys-card";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import type { SigningKeyRow } from "@/lib/galmee/signing-keys";

type Result = { ok: true } | { ok: false; code: "forbidden" | "reauth" | "generic" };

/** The kit card with this app's Ethiopian date format and server actions. */
export function ReceiptKeyScreen(props: {
  lang: Locale;
  keys: SigningKeyRow[];
  canManage: boolean;
  onReplace: () => Promise<Result>;
  onRevoke: (keyId: string, reason: string) => Promise<Result>;
  confirmPassword: (password: string) => Promise<"ok" | "wrong" | "generic">;
}) {
  return <SigningKeysCard {...props} formatDate={(iso) => formatEthiopianDate(iso.slice(0, 10), props.lang)} />;
}
