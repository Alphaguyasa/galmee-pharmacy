import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { ItemForm } from "@/components/stock/item-form";
import type { Locale } from "@/i18n/config";
import { itemName } from "@/lib/format";
import { getMedicine } from "@/server/dal/medicine";
import { getSession } from "@/server/dal/session";
import { itemIdSchema } from "@/server/validation";

export default async function EditMedicinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!itemIdSchema.safeParse(id).success) notFound();
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") redirect(`/stock/${id}`);
  const [medicine, t, locale] = await Promise.all([
    getMedicine(id),
    getTranslations("medicine"),
    getLocale() as Promise<Locale>,
  ]);
  if (!medicine) notFound();

  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-1">
        <Link
          href={`/stock/${id}`}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold break-words text-primary hover:underline"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          {itemName(medicine.names, locale)}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("editTitle")}</h1>
      </div>
      <ItemForm
        item={{
          id: medicine.id,
          nameEn: medicine.names.en,
          nameAm: medicine.names.am ?? "",
          nameOm: medicine.names.om ?? "",
          sku: medicine.sku ?? "",
          unit: medicine.unit,
          price: medicine.price,
          cost: medicine.cost,
          reorderLevel: medicine.reorderLevel,
          tracksExpiry: medicine.tracksExpiry,
          unitLocked: medicine.onHand > 0,
        }}
      />
    </div>
  );
}
