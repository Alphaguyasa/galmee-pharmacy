import { getLocale, getTranslations } from "next-intl/server";
import { saveMessageTimes } from "@/actions/telegram";
import { NotifySettingsForm } from "@/components/galmee/notify-settings-form";
import { TeamTelegram } from "@/components/telegram/team-telegram";
import { TelegramConnect } from "@/components/telegram/telegram-connect";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { getSession } from "@/server/dal/session";
import { getNotifySettings, getTelegramOverview, linkKindFor } from "@/server/dal/telegram";

/** Connect this person's Telegram to the pharmacy: evening summary and /today for owners and managers. */
export default async function TelegramPage() {
  const [session, overview, notify, t, locale] = await Promise.all([
    getSession(),
    getTelegramOverview(),
    getNotifySettings(),
    getTranslations("telegram"),
    getLocale() as Promise<Locale>,
  ]);
  const kind = linkKindFor(session.profile.role);

  return (
    <div className="grid max-w-md gap-5">
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t(kind === "owner" ? "introOwner" : "introStaff")}</p>
      </div>
      <TelegramConnect
        links={overview.mine.map((l) => ({ id: l.id, since: formatEthiopianDate(new Date(l.createdAt), locale) }))}
      />
      {overview.team !== null ? (
        <TeamTelegram
          team={overview.team.map((m) => ({
            userId: m.userId,
            name: m.name,
            role: m.role,
            inactive: m.inactive,
            links: m.links.map((l) => ({ id: l.id, kind: l.kind, since: formatEthiopianDate(new Date(l.createdAt), locale) })),
          }))}
        />
      ) : null}
      <NotifySettingsForm initial={notify} lang={locale} canEdit={kind === "owner"} onSave={saveMessageTimes} />
      {overview.customersOnTelegram !== null ? (
        <p className="text-sm text-muted-foreground">{t("customersCount", { count: overview.customersOnTelegram })}</p>
      ) : null}
    </div>
  );
}
