import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { NotebookImport } from "@/components/customers/notebook-import";
import { canImport } from "@/lib/galmee/notebook-import";
import { listWaitingNotebookPages } from "@/server/dal/notebook-pages";
import { getSession } from "@/server/dal/session";

/** Reading a page can take up to a minute. */
export const maxDuration = 90;

export default async function NotebookImportPage() {
  const [session, t, locale] = await Promise.all([getSession(), getTranslations("customers"), getLocale()]);
  if (!canImport(session.profile.role)) redirect("/customers");
  const waiting = await listWaitingNotebookPages();
  return (
    <div className="grid max-w-3xl gap-5">
      <div className="grid gap-1">
        <Link href="/customers" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("notebookTitle")}</h1>
        <p className="text-muted-foreground">{t("notebookIntro")}</p>
      </div>
      <NotebookImport lang={locale} role={session.profile.role} tenantId={session.tenant.id} waiting={waiting} />
    </div>
  );
}
