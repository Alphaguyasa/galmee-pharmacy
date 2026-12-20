import { getLocale, getTranslations } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { BookBanner } from "@/components/galmee/book-banner";
import { HabitPing } from "@/components/galmee/habit-ping";
import { bookKind } from "@/lib/galmee/book-kind";
import { getSession } from "@/server/dal/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ userId, profile, tenant }, tRoles, locale] = await Promise.all([getSession(), getTranslations("roles"), getLocale()]);
  return (
    <AppShell
      tenantName={tenant.name}
      logoUrl={tenant.logoUrl}
      userName={profile.fullName}
      roleLabel={tRoles(profile.role)}
      role={profile.role}
      notice={<BookBanner tenantId={tenant.id} kind={bookKind(tenant.name, tenant.createdAt)} lang={locale} />}
    >
      <HabitPing userId={userId} />
      {children}
    </AppShell>
  );
}
