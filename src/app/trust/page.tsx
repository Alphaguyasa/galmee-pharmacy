import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { GalmeeWordmark } from "@/components/galmee/brand";
import { TrustScreen } from "@/components/galmee/trust-screen";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SECURITY_CONTACT, TRUST_CHECKLIST } from "@/lib/trust-claims";

export const metadata: Metadata = { title: "Your data and Galmee" };

/** Public page: whose data it is, who sees it, and how to report a problem. No login. */
export default async function Page() {
  const locale = await getLocale();
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col gap-6 px-4 py-6">
      <div className="flex items-center justify-between">
        <GalmeeWordmark />
        <LanguageSwitcher />
      </div>
      <TrustScreen lang={locale} checklist={TRUST_CHECKLIST} contact={SECURITY_CONTACT} />
    </main>
  );
}
