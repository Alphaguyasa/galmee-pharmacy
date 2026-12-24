import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ReceiveForm } from "@/components/stock/receive-form";
import { listReceivableItems, listSuppliers } from "@/server/dal/purchasing";
import { mayUseSuppliers } from "@/server/dal/supplier-debts";
import { getSession } from "@/server/dal/session";
import { itemIdSchema } from "@/server/validation";

export default async function ReceivePage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const wanted = itemIdSchema.safeParse((await searchParams).item);
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");

  const [suppliers, items, t, supplierBook] = await Promise.all([listSuppliers(), listReceivableItems(), getTranslations("receive"), mayUseSuppliers()]);

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-1">
        <Link href="/stock" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      </div>
      <ReceiveForm supplierBook={supplierBook} suppliers={suppliers} items={items} initialItemId={wanted.success ? wanted.data : undefined} />
    </div>
  );
}
