import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, PackagePlus } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ShelfCount } from "@/components/stock/shelf-count";
import { getSession } from "@/server/dal/session";
import { listCountItems } from "@/server/dal/shelf";

export default async function ShelfCountPage() {
  const { profile, tenant } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const [items, t, tStock] = await Promise.all([listCountItems(), getTranslations("shelfCount"), getTranslations("stock")]);

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {tStock("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      {items.length === 0 ? <EmptyState icon={PackagePlus} message={tStock("empty")} /> : <ShelfCount items={items} tenantId={tenant.id} />}
    </div>
  );
}
