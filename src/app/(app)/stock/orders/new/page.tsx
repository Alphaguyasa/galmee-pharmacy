import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ReceiveForm } from "@/components/stock/receive-form";
import { listReceivableItems, listSuppliers } from "@/server/dal/purchasing";
import { getSession } from "@/server/dal/session";

export default async function NewOrderPage() {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");

  const [suppliers, items, t] = await Promise.all([listSuppliers(), listReceivableItems(), getTranslations("orders")]);

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-1">
        <Link href="/stock/orders" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("backToOrders")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("newTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("newIntro")}</p>
      </div>
      <ReceiveForm suppliers={suppliers} items={items} mode="order" />
    </div>
  );
}
