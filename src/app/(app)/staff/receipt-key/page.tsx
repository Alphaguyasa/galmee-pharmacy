import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { confirmPassword } from "@/actions/reauth";
import { replaceReceiptKey, revokeReceiptKey } from "@/actions/signing-keys";
import { ReceiptKeyScreen } from "@/components/staff/receipt-key-screen";
import type { Locale } from "@/i18n/config";
import { staffStrings } from "@/lib/galmee/staff";
import { getSession } from "@/server/dal/session";
import { listSigningKeys } from "@/server/dal/signing-keys";

/** Owner and managers see the receipt-signing key; only the owner can replace or revoke it. */
export default async function ReceiptKeyPage() {
  const session = await getSession();
  if (session.profile.role !== "owner" && session.profile.role !== "manager") redirect("/");
  const [keys, locale] = await Promise.all([listSigningKeys(), getLocale() as Promise<Locale>]);
  return (
    <div className="grid max-w-2xl gap-4">
      <Link href="/staff" className="text-sm text-primary underline-offset-4 hover:underline">
        ← {staffStrings(locale).title}
      </Link>
      <ReceiptKeyScreen
        lang={locale}
        keys={keys}
        canManage={session.profile.role === "owner"}
        onReplace={replaceReceiptKey}
        onRevoke={revokeReceiptKey}
        confirmPassword={confirmPassword}
      />
    </div>
  );
}
