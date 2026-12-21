import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { LogOut } from "lucide-react";
import { logout } from "@/actions/auth";
import { AppNav } from "@/components/app-nav";
import { OfflineBanner } from "@/components/galmee/offline-banner";
import { OfflineSync } from "@/components/offline-sync";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeChoice } from "@/components/galmee/theme-choice";
import { parseTheme, THEME_COOKIE } from "@/lib/galmee/theme";
import { setTheme } from "@/lib/galmee/theme-action";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

type ShellProps = {
  tenantName: string;
  logoUrl: string | null;
  userName: string;
  roleLabel: string;
  /** The raw role, for who may discard a refused offline sale. */
  role: string;
  /** A strip under the header for every screen, e.g. which book is open. */
  notice?: React.ReactNode;
  children: React.ReactNode;
};

function TenantBadge({
  tenantName,
  logoUrl,
  inverse = false,
}: Pick<ShellProps, "tenantName" | "logoUrl"> & { inverse?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- tenant logos come from Supabase Storage
        <img src={logoUrl} alt="" className="size-8 rounded-lg object-cover" />
      ) : (
        <Logo inverse={inverse} />
      )}
      <span className="truncate font-bold">{tenantName}</span>
    </div>
  );
}

export async function AppShell({ tenantName, logoUrl, userName, roleLabel, role, notice, children }: ShellProps) {
  const [t, tCommon, locale, store] = await Promise.all([
    getTranslations("auth"),
    getTranslations("common"),
    getLocale(),
    cookies(),
  ]);
  const theme = parseTheme(store.get(THEME_COOKIE)?.value);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-3 focus:text-foreground"
      >
        {tCommon("skipToContent")}
      </a>
      <aside className="hidden border-r bg-card md:flex md:flex-col md:gap-6 md:p-4">
        <div className="flex items-center justify-between gap-2">
          <TenantBadge tenantName={tenantName} logoUrl={logoUrl} />
          <OfflineSync role={role} replays={false} />
        </div>
        <AppNav variant="side" />
        <div className="mt-auto grid gap-3">
          <div className="text-sm">
            <div className="truncate font-medium">{userName}</div>
            <div className="text-muted-foreground">{roleLabel}</div>
          </div>
          <LanguageSwitcher />
          <ThemeChoice value={theme} lang={locale} onChange={setTheme} />
          <form action={logout}>
            <Button variant="outline" size="sm" className="w-full">
              <LogOut aria-hidden />
              {t("logout")}
            </Button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 bg-primary px-4 text-primary-foreground md:hidden">
          <TenantBadge tenantName={tenantName} logoUrl={logoUrl} inverse />
          <div className="flex items-center gap-1">
            {/* On a phone the header is tight: the chip shows only when something waits or was refused. */}
            <OfflineSync role={role} className="bg-card data-[sync=synced]:hidden" />
            <LanguageSwitcher inverse />
            <form action={logout}>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("logout")}
                className="text-primary-foreground hover:bg-white/15 hover:text-primary-foreground"
              >
                <LogOut aria-hidden />
              </Button>
            </form>
          </div>
        </header>
        <OfflineBanner label={tCommon("offline")} />
        {notice}
        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-24 md:p-8">{children}</main>
      </div>

      <AppNav variant="bottom" />
    </div>
  );
}
