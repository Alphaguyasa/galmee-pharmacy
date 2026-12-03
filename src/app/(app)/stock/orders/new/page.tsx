import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ReceiveForm } from "@/components/stock/receive-form";
import { suggestOrderLines } from "@/lib/order-suggestions";
import { getBuyList } from "@/server/dal/buy-list";
import { listReceivableItems, listSuppliers, type ReceivableItemDTO } from "@/server/dal/purchasing";
import { getSession } from "@/server/dal/session";

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/stock");
  const fromBuyList = (await searchParams).from === "buy-list";

  const [suppliers, items, t, buyList] = await Promise.all([
    listSuppliers(),
    listReceivableItems(),
    getTranslations("orders"),
    fromBuyList ? getBuyList() : Promise.resolve(null),
  ]);

  let draft: { item: ReceivableItemDTO; qty: number }[] = [];
  let skipped = 0;
  if (buyList) {
    const byId = new Map(items.map((it) => [it.id, it]));
    const { lines, notOnList } = suggestOrderLines(buyList);
    draft = lines.flatMap((l) => {
      const item = byId.get(l.itemId);
      return item ? [{ item, qty: l.qty }] : [];
    });
    skipped = notOnList + (lines.length - draft.length);
  }

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-1">
        <Link href="/stock/orders" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("backToOrders")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("newTitle")}</h1>
        {fromBuyList ? (
          <div className="grid gap-1 text-sm text-muted-foreground" role="status">
            <p>{draft.length > 0 ? t("fromBuyListIntro", { count: draft.length }) : t("fromBuyListEmpty")}</p>
            {skipped > 0 ? <p>{t("fromBuyListSkipped", { count: skipped })}</p> : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("newIntro")}</p>
        )}
      </div>
      <ReceiveForm suppliers={suppliers} items={items} mode="order" initialLines={draft} />
    </div>
  );
}
