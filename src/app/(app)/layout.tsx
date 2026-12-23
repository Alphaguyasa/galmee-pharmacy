import { getLocale, getTranslations } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { BillingFrame } from "@/components/billing/billing-frame";
import { BillingBanner } from "@/components/galmee/billing-banner";
import { BookBanner } from "@/components/galmee/book-banner";
import { HabitPing } from "@/components/galmee/habit-ping";
import { PageKeeper } from "@/components/galmee/page-keeper";
import { bookKind } from "@/lib/galmee/book-kind";
import { getSession } from "@/server/dal/session";

/** Screens the counter needs without a network, kept on the phone even before they are opened. */
const KEEP = ["/", "/sell", "/customers"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ userId, profile, tenant }, tRoles, locale] = await Promise.all([getSession(), getTranslations("roles"), getLocale()]);
  const canPay = profile.role === "owner" || profile.role === "manager";
  return (
    <BillingFrame tenantId={tenant.id}>
      <AppShell
        tenantName={tenant.name}
        logoUrl={tenant.logoUrl}
        userName={profile.fullName}
        roleLabel={tRoles(profile.role)}
        role={profile.role}
        notice={
          <>
            <BookBanner tenantId={tenant.id} kind={bookKind(tenant.name, tenant.createdAt)} lang={locale} />
            <BillingBanner lang={locale} howToPayHref={canPay ? "/subscription#pay" : undefined} />
          </>
        }
      >
        <HabitPing userId={userId} />
        <PageKeeper userId={userId} always={KEEP} />
        {children}
      </AppShell>
    </BillingFrame>
  );
}
