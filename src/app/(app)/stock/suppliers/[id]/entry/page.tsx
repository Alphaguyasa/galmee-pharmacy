import { getTranslations } from "next-intl/server";
import { SupplierScreen, supplierOr404 } from "@/components/stock/supplier-book";
import { SupplierEntryForm } from "@/components/stock/supplier-debt-forms";
import { addisToday } from "@/lib/ethiopian-date";

/** Goods taken on credit, or a payment. After a delivery the amount is already filled in. */
export default async function SupplierEntryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kind?: string; amount?: string }> }) {
  const [{ id }, { kind: raw, amount }] = await Promise.all([params, searchParams]);
  const kind = raw === "payment" ? "payment" : "bill";
  const [t, supplier] = await Promise.all([getTranslations("supplierDebts"), supplierOr404(id)]);
  const start = kind === "bill" && typeof amount === "string" && /^\d{1,9}(\.\d{1,2})?$/.test(amount) ? amount : undefined;
  return (
    <SupplierScreen supplier={supplier} title={t(kind)}>
      <SupplierEntryForm supplierId={supplier.id} kind={kind} owed={supplier.balance} today={addisToday()} amount={start} />
    </SupplierScreen>
  );
}
