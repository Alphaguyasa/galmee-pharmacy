import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import type { Locale } from "@/i18n/config";
import { addisToday, ethiopianMonthRange } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/format";
import { summarizeBySupplier } from "@/lib/supplier-history";
import { SupplierList } from "@/components/stock/supplier-list";
import { listAllSuppliers, listHistoryOrders } from "@/server/dal/purchasing";
import { getSession } from "@/server/dal/session";

export default async function SuppliersPage() {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const [suppliers, orders, t, th, locale] = await Promise.all([
    listAllSuppliers(),
    listHistoryOrders(),
    getTranslations("suppliers"),
    getTranslations("supplierHistory"),
    getLocale() as Promise<Locale>,
  ]);
  const today = addisToday();
  const summaries = summarizeBySupplier(orders, today, ethiopianMonthRange(today));
  const withOrders = suppliers
    .filter((s) => (summaries.get(s.id)?.orders ?? 0) > 0)
    .sort((a, b) => (summaries.get(b.id)?.spentThisMonth ?? 0) - (summaries.get(a.id)?.spentThisMonth ?? 0) || a.name.localeCompare(b.name));

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-2">
        <Link href="/stock" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      {withOrders.length > 0 ? (
        <section aria-labelledby="history-heading" className="grid gap-2">
          <h2 id="history-heading" className="text-lg font-bold">
            {th("heading")}
          </h2>
          <ListSheet>
            {withOrders.map((s) => {
              const sum = summaries.get(s.id)!;
              return (
                <ListRow
                  key={s.id}
                  href={`/stock/suppliers/${s.id}`}
                  title={s.name}
                  sub={
                    <span className="num">
                      {th("rowOrders", { count: sum.orders })}
                      {sum.late > 0 ? ` · ${th("rowLate", { count: sum.late })}` : ""}
                      {sum.short > 0 ? ` · ${th("rowShort", { count: sum.short })}` : ""}
                    </span>
                  }
                  right={
                    <span className="grid justify-items-end">
                      <span className="num font-semibold">{formatBirr(sum.spentThisMonth, locale)}</span>
                      <span className="text-xs text-muted-foreground">{th("thisMonth")}</span>
                    </span>
                  }
                />
              );
            })}
          </ListSheet>
        </section>
      ) : null}
      <SupplierList initial={suppliers} />
    </div>
  );
}
