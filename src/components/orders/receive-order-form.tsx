"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { receiveOrder } from "@/actions/stock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { daysBetween, formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatQty, itemName } from "@/lib/format";
import { checkReceiveDrafts, remainingQty, type ReceiveDraft } from "@/lib/purchase-orders";
import { cn } from "@/lib/utils";
import type { OrderLineDTO } from "@/server/dal/purchasing";
import { steadily } from "@/lib/galmee/steady";

type Draft = Pick<ReceiveDraft, "qty" | "unitCost" | "batchNo" | "expiryDate">;

/** Today in Addis Ababa (UTC+3), the same day the server checks expiry against. */
function addisToday(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function ReceiveOrderForm({ orderId, lines }: { orderId: string; lines: OrderLineDTO[] }) {
  const t = useTranslations("orders");
  const tStock = useTranslations("stock");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const open = lines.filter((l) => remainingQty(l) > 0);
  // Every line starts at "all of it arrived"; the owner lowers what is short.
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      open.map((l) => [
        l.id,
        {
          qty: String(remainingQty(l)),
          unitCost: String(l.unitCost),
          batchNo: l.batchNo ?? "",
          expiryDate: l.expiryDate ?? "",
        },
      ]),
    ),
  );
  const [error, setError] = useState<{
    lineId?: string;
    message: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const today = addisToday();

  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);
  const setField = (lineId: string, field: keyof Draft, value: string) =>
    setDrafts((d) => ({ ...d, [lineId]: { ...d[lineId], [field]: value } }));

  function submit() {
    setError(null);
    const check = checkReceiveDrafts(
      open.map((l) => ({
        lineId: l.id,
        remaining: remainingQty(l),
        tracksExpiry: l.tracksExpiry,
        ...drafts[l.id],
      })),
      today,
    );
    if (!check.ok) {
      if (check.error === "nothing") return setError({ message: t("errorNothing") });
      const key = {
        qty: "errorQty",
        overReceipt: "errorOverReceipt",
        cost: "errorCost",
        expiryRequired: "errorExpiryRequired",
        expired: "errorExpired",
      } as const;
      const line = open.find((l) => l.id === check.lineId);
      return setError({
        lineId: check.lineId,
        message: t("lineError", {
          name: line ? itemName(line.names, locale) : "",
          error: t(key[check.error]),
        }),
      });
    }
    const seen = Object.fromEntries(open.map((l) => [l.id, l.receivedQty]));
    startTransition(steadily(async () => {
      const result = await receiveOrder({ orderId, seen, lines: check.lines });
      if (result.ok) {
        // What just came in, for the supplier book: the order itself only knows the sum of all deliveries.
        const cost = check.lines.reduce((sum, l) => sum + Math.round(l.qty * l.unitCost * 100), 0) / 100;
        router.replace(cost > 0 ? `/stock/orders/${orderId}?arrived=${cost.toFixed(2)}` : `/stock/orders/${orderId}`);
        router.refresh();
        return;
      }
      if (result.code === "changed") {
        // Someone (or an earlier tap) already received part of this order: show the new state.
        router.refresh();
        setError({ message: t("errorChanged") });
        return;
      }
      const key = {
        expired: "errorExpired",
        expiryRequired: "errorExpiryRequired",
        overReceipt: "errorOverReceipt",
        cancelled: "errorCancelled",
        forbidden: "errorForbidden",
        notFound: "errorNotFound",
        generic: "errorReceiveGeneric",
      } as const;
      setError({ message: t(key[result.code]) });
    }));
  }

  return (
    <section className="grid gap-4" aria-labelledby="receive-heading">
      <div className="grid gap-1">
        <h2 id="receive-heading" className="text-lg font-semibold">
          {t("receiveHeading")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("receiveIntro")}</p>
      </div>

      <ul className="grid gap-3">
        {open.map((line) => {
          const draft = drafts[line.id];
          const remaining = remainingQty(line);
          const days = draft.expiryDate ? daysBetween(draft.expiryDate) : null;
          const name = itemName(line.names, locale);
          const id = (field: string) => `${field}-${line.id}`;
          return (
            <li
              key={line.id}
              className={cn("grid gap-3 rounded-md border bg-card p-3", error?.lineId === line.id && "border-urgent")}
            >
              <div className="grid gap-0.5">
                <p className="font-semibold break-words">{name}</p>
                <p className="num text-sm text-muted-foreground">
                  {t("stillToCome", {
                    qty: formatQty(remaining),
                    unit: unitLabel(line.unit),
                  })}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor={id("qty")}>{t("arrivedQty")}</Label>
                  <Input
                    id={id("qty")}
                    className="num"
                    inputMode="decimal"
                    autoComplete="off"
                    value={draft.qty}
                    onChange={(e) => setField(line.id, "qty", e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={id("cost")}>{t("unitCost")}</Label>
                  <Input
                    id={id("cost")}
                    className="num"
                    inputMode="decimal"
                    autoComplete="off"
                    value={draft.unitCost}
                    onChange={(e) => setField(line.id, "unitCost", e.target.value)}
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={id("batch")}>{t("batch")}</Label>
                <Input
                  id={id("batch")}
                  className="num"
                  maxLength={60}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={draft.batchNo}
                  onChange={(e) => setField(line.id, "batchNo", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={id("expiry")}>{line.tracksExpiry ? t("expiry") : t("expiryOptional")}</Label>
                <Input
                  id={id("expiry")}
                  type="date"
                  className="num"
                  min={today}
                  aria-describedby={id("expiry-note")}
                  value={draft.expiryDate}
                  onChange={(e) => setField(line.id, "expiryDate", e.target.value)}
                />
                <p id={id("expiry-note")} className="num text-sm text-muted-foreground">
                  {draft.expiryDate && days !== null
                    ? t("expiryPreview", {
                        date: formatEthiopianDate(draft.expiryDate, locale),
                        days,
                      })
                    : t("expiryHint")}
                </p>
              </div>
            </li>
          );
        })}
      </ul>

      <p aria-live="polite" className={cn("text-sm font-semibold text-expiry-red", !error && "sr-only")}>
        {error?.message}
      </p>

      <Button type="button" size="lg" className="w-full" disabled={pending} aria-busy={pending} onClick={submit}>
        {t("receiveSubmit")}
      </Button>
    </section>
  );
}
