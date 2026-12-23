"use client";

import { typedNumber } from "@/lib/galmee/typed-number";
import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { addSupplier, placeOrder, receiveDelivery } from "@/actions/stock";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { daysBetween, formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr, formatQty, itemName } from "@/lib/format";
import { pickOnEnter } from "@/lib/sell-enter";
import { BarcodeScanner } from "@/components/sell/barcode-scanner";
import { cn } from "@/lib/utils";
import { PriceAlerts, type PriceAlertRow } from "@/components/stock/price-alerts";
import { pricesAfterDelivery, usualMarkup } from "@/lib/price-check";
import type { ReceivableItemDTO, SupplierDTO } from "@/server/dal/purchasing";
import { steadily } from "@/lib/galmee/steady";

type Line = {
  key: string;
  item: ReceivableItemDTO;
  qty: number;
  unitCost: number;
  batchNo: string;
  expiryDate: string;
};

const BLANK = { qty: "", cost: "", batchNo: "", expiryDate: "" };
const selectClass =
  "flex h-12 w-full rounded-md border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

/**
 * "delivery": the goods are here now, so batch and expiry are asked per line and stock goes up.
 * "order": the goods are ordered from the supplier; batch and expiry are entered when they arrive.
 */
export function ReceiveForm({
  suppliers: initialSuppliers,
  items,
  mode = "delivery",
  initialLines = [],
  initialItemId,
  supplierBook = false,
}: {
  suppliers: SupplierDTO[];
  items: ReceivableItemDTO[];
  mode?: "delivery" | "order";
  /** A draft to start from (an order drafted from the buy list); each line stays editable. */
  initialLines?: { item: ReceivableItemDTO; qty: number }[];
  /** The medicine already picked (coming from its own page). */
  initialItemId?: string;
  /** What is owed to suppliers is kept here too: after a delivery the debt can be written down. */
  supplierBook?: boolean;
}) {
  const initialItem = initialItemId ? (items.find((it) => it.id === initialItemId) ?? null) : null;
  const t = useTranslations("receive");
  const tOrders = useTranslations("orders");
  const router = useRouter();
  const ordering = mode === "order";
  const [expectedDate, setExpectedDate] = useState("");
  const tStock = useTranslations("stock");
  const tDebts = useTranslations("supplierDebts");
  const locale = useLocale() as Locale;
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [supplierId, setSupplierId] = useState("");
  const [addingSupplier, setAddingSupplier] = useState(initialSuppliers.length === 0);
  const [supplierDraft, setSupplierDraft] = useState({ name: "", phone: "" });
  const [query, setQuery] = useState("");
  const [item, setItem] = useState<ReceivableItemDTO | null>(initialItem);
  const [draft, setDraft] = useState(() =>
    initialItem && initialItem.cost > 0 ? { ...BLANK, cost: String(initialItem.cost) } : BLANK,
  );
  const [lines, setLines] = useState<Line[]>(() =>
    initialLines.map((l) => ({
      key: crypto.randomUUID(),
      item: l.item,
      qty: l.qty,
      unitCost: l.item.cost,
      batchNo: "",
      expiryDate: "",
    })),
  );
  // Stays the same across retries so a repeated tap or lost reply cannot add stock twice.
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  /** What the goods just received cost, for the supplier book. */
  const [received, setReceived] = useState<{ supplier: string; amount: number } | null>(null);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlertRow[]>([]);
  const [pending, startTransition] = useTransition();

  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return items
      .filter((it) =>
        [it.names.en, it.names.am, it.names.om, it.sku].some((value) => value?.toLowerCase().includes(needle)),
      )
      .slice(0, 6);
  }, [items, query]);
  const qtyRef = useRef<HTMLInputElement>(null);

  const today = new Date().toISOString().slice(0, 10);
  const expiryDays = draft.expiryDate ? daysBetween(draft.expiryDate) : null;

  /** A code from the camera or a typing scanner: the drug with exactly that code (or the only match) is picked. */
  function pickByCode(code: string): boolean {
    const needle = code.trim().toLowerCase();
    if (!needle) return false;
    const found = items.filter((it) =>
      [it.names.en, it.names.am, it.names.om, it.sku].some((value) => value?.toLowerCase().includes(needle)),
    );
    const pick = pickOnEnter(code, found, () => true);
    if (pick.kind !== "add") return false;
    chooseItem(pick.item);
    requestAnimationFrame(() => qtyRef.current?.focus());
    return true;
  }

  function chooseItem(next: ReceivableItemDTO) {
    setItem(next);
    setQuery("");
    setDraft((d) => ({ ...d, cost: next.cost > 0 ? String(next.cost) : d.cost }));
    setError(null);
  }

  function saveSupplier() {
    setError(null);
    if (!supplierDraft.name.trim()) {
      setError(t("errorSupplierName"));
      return;
    }
    startTransition(steadily(async () => {
      const result = await addSupplier(supplierDraft);
      if (result.ok) {
        setSuppliers((list) => [...list, result.supplier].sort((a, b) => a.name.localeCompare(b.name)));
        setSupplierId(result.supplier.id);
        setAddingSupplier(false);
        setSupplierDraft({ name: "", phone: "" });
      } else {
        setError(
          result.code === "duplicate"
            ? t("errorSupplierDuplicate")
            : result.code === "forbidden"
              ? t("errorForbidden")
              : t("errorGeneric"),
        );
      }
    }));
  }

  function addLine() {
    setError(null);
    const qty = typedNumber(draft.qty, 3) ?? Number.NaN;
    const unitCost = typedNumber(draft.cost) ?? Number.NaN;
    if (!item) return setError(t("errorItem"));
    if (!Number.isFinite(qty) || qty <= 0) return setError(t("errorQty"));
    if (draft.cost.trim() === "" || !Number.isFinite(unitCost) || unitCost < 0) return setError(t("errorCost"));
    if (!ordering && item.tracksExpiry && !draft.expiryDate) return setError(t("errorExpiryRequired"));
    if (!ordering && draft.expiryDate && expiryDays !== null && expiryDays <= 0) return setError(t("errorExpired"));
    setLines((list) => [
      ...list,
      { key: crypto.randomUUID(), item, qty, unitCost, batchNo: draft.batchNo.trim(), expiryDate: draft.expiryDate },
    ]);
    setItem(null);
    setDraft(BLANK);
  }

  function submit() {
    setError(null);
    if (!supplierId) return setError(t("errorSupplier"));
    if (lines.length === 0) return setError(ordering ? tOrders("errorNoLines") : t("errorNoLines"));
    if (lines.some((line) => !Number.isFinite(line.qty) || line.qty <= 0)) return setError(t("errorQty"));
    if (ordering) {
      startTransition(steadily(async () => {
        const result = await placeOrder({
          supplierId,
          clientRef,
          expectedDate: expectedDate || undefined,
          lines: lines.map((line) => ({ itemId: line.item.id, qty: line.qty, unitCost: line.unitCost })),
        });
        if (result.ok) {
          router.push(`/stock/orders/${result.orderId}`);
        } else {
          const key = { forbidden: "errorForbidden", notFound: "errorNotFound", generic: "errorGeneric" } as const;
          setError(tOrders(key[result.code]));
        }
      }));
      return;
    }
    startTransition(steadily(async () => {
      const result = await receiveDelivery({
        supplierId,
        clientRef,
        lines: lines.map((line) => ({
          itemId: line.item.id,
          qty: line.qty,
          unitCost: line.unitCost,
          batchNo: line.batchNo || undefined,
          expiryDate: line.expiryDate || undefined,
        })),
      });
      if (result.ok) {
        setPriceAlerts(
          pricesAfterDelivery(lines.map((l) => ({ id: l.item.id, names: l.item.names, price: l.item.price, cost: l.unitCost })), usualMarkup(items)),
        );
        setReceived({ supplier: supplierId, amount: lines.reduce((sum, l) => sum + Math.round(l.qty * l.unitCost * 100), 0) / 100 });
        setLines([]);
        setClientRef(crypto.randomUUID());
        setDone(true);
      } else {
        const key = {
          expired: "errorExpired",
          expiryRequired: "errorExpiryRequired",
          forbidden: "errorForbidden",
          notFound: "errorNotFound",
          generic: "errorGeneric",
        } as const;
        setError(t(key[result.code]));
      }
    }));
  }

  if (done) {
    return (
      <div className="grid gap-5">
        <div className="grid justify-items-start gap-3 rounded-md border p-5" role="status">
          <p className="font-semibold">{t("success")}</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/stock" className={cn(buttonVariants({ size: "lg" }))}>
              {t("viewStock")}
            </Link>
            <Button size="lg" variant="outline" onClick={() => setDone(false)}>
              {t("another")}
            </Button>
          </div>
          {supplierBook && received && received.amount > 0 ? (
            <Link
              href={`/stock/suppliers/${received.supplier}/entry?kind=bill&amount=${received.amount.toFixed(2)}`}
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-auto min-h-12 whitespace-normal")}
            >
              {tDebts("onCredit")}
            </Link>
          ) : null}
        </div>
        <PriceAlerts rows={priceAlerts} />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="grid justify-items-start gap-3 rounded-md border p-5">
        <p>{t("noItemsYet")}</p>
        <Link href="/stock/new" className={cn(buttonVariants({ size: "lg" }))}>
          {tStock("newItem")}
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <section className="grid gap-2">
        <Label htmlFor="supplier">{t("supplier")}</Label>
        {addingSupplier ? (
          <div className="grid gap-3 rounded-md border p-3">
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-name">{t("supplierName")}</Label>
              <Input
                id="supplier-name"
                value={supplierDraft.name}
                maxLength={120}
                autoComplete="off"
                onChange={(e) => setSupplierDraft((s) => ({ ...s, name: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-phone">{t("supplierPhone")}</Label>
              <Input
                id="supplier-phone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                maxLength={20}
                value={supplierDraft.phone}
                onChange={(e) => setSupplierDraft((s) => ({ ...s, phone: e.target.value }))}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="lg" variant="outline" disabled={pending} onClick={saveSupplier}>
                {t("saveSupplier")}
              </Button>
              {suppliers.length > 0 ? (
                <Button type="button" size="lg" variant="ghost" onClick={() => setAddingSupplier(false)}>
                  {t("cancel")}
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <select
              id="supplier"
              className={selectClass}
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">{t("chooseSupplier")}</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <Button type="button" size="lg" variant="outline" className="shrink-0" onClick={() => setAddingSupplier(true)}>
              {t("newSupplier")}
            </Button>
          </div>
        )}
      </section>

      <section className="grid gap-3 rounded-md border p-3" aria-label={t("addLine")}>
        {item ? (
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 font-semibold break-words">{itemName(item.names, locale)}</p>
            <Button type="button" variant="ghost" size="lg" className="shrink-0" onClick={() => setItem(null)}>
              {t("changeItem")}
            </Button>
          </div>
        ) : (
          <div className="grid gap-1.5">
            <Label htmlFor="item-search">{t("item")}</Label>
            <Input
              id="item-search"
              type="search"
              value={query}
              autoComplete="off"
              spellCheck={false}
              placeholder={t("itemSearch")}
              enterKeyHint="search"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // A scanner that types the code and Enter (or Enter on a single match) picks the drug, then quantity.
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                pickByCode(query);
              }}
            />
            <BarcodeScanner
              onCode={(code) => {
                if (!pickByCode(code)) setQuery(code);
              }}
            />
            {matches.length > 0 ? (
              <ul className="divide-y rounded-md border">
                {matches.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="flex min-h-12 w-full items-center px-3 py-2 text-left"
                      onClick={() => chooseItem(m)}
                    >
                      {itemName(m.names, locale)}
                    </button>
                  </li>
                ))}
              </ul>
            ) : query.trim() ? (
              <p className="text-sm text-muted-foreground">{t("noMatch")}</p>
            ) : null}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="qty">{t("qty")}</Label>
            <Input
              id="qty"
              ref={qtyRef}
              className="num"
              inputMode="decimal"
              autoComplete="off"
              value={draft.qty}
              onChange={(e) => setDraft((d) => ({ ...d, qty: e.target.value }))}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cost">{t("cost")}</Label>
            <Input
              id="cost"
              className="num"
              inputMode="decimal"
              autoComplete="off"
              value={draft.cost}
              onChange={(e) => setDraft((d) => ({ ...d, cost: e.target.value }))}
            />
          </div>
        </div>

        {ordering ? null : (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="batch">{t("batch")}</Label>
              <Input
                id="batch"
                className="num"
                maxLength={60}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={draft.batchNo}
                onChange={(e) => setDraft((d) => ({ ...d, batchNo: e.target.value }))}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="expiry">{t("expiry")}</Label>
              <Input
                id="expiry"
                type="date"
                className="num"
                min={today}
                aria-describedby="expiry-note"
                value={draft.expiryDate}
                onChange={(e) => setDraft((d) => ({ ...d, expiryDate: e.target.value }))}
              />
              <p id="expiry-note" className="num text-sm text-muted-foreground">
                {draft.expiryDate && expiryDays !== null
                  ? t("expiryPreview", {
                      date: formatEthiopianDate(draft.expiryDate, locale),
                      days: expiryDays,
                    })
                  : t("expiryHint")}
              </p>
            </div>
          </>
        )}

        <Button type="button" size="lg" variant="outline" onClick={addLine}>
          {ordering ? tOrders("addLine") : t("addLine")}
        </Button>
      </section>

      {lines.length > 0 ? (
        <section className="grid gap-2">
          <h2 className="font-semibold">{ordering ? tOrders("linesHeading") : t("linesHeading")}</h2>
          <ul className="divide-y rounded-md border bg-card">
            {lines.map((line) => (
              <li key={line.key} className="flex items-center justify-between gap-3 p-3">
                <div className="grid min-w-0 gap-0.5">
                  <p className="font-semibold break-words">{itemName(line.item.names, locale)}</p>
                  <p className="num text-sm text-muted-foreground">
                    {t("lineSummary", {
                      qty: formatQty(line.qty),
                      unit: unitLabel(line.item.unit),
                      cost: formatBirr(line.unitCost, locale),
                    })}
                  </p>
                  {ordering ? (
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      className="num mt-1 h-11 w-28"
                      aria-label={t("qtyFor", { name: itemName(line.item.names, locale) })}
                      defaultValue={line.qty}
                      onChange={(e) => {
                        const qty = typedNumber(e.target.value, 3) ?? NaN;
                        setLines((list) => list.map((l) => (l.key === line.key ? { ...l, qty } : l)));
                      }}
                    />
                  ) : null}
                  {line.expiryDate ? (
                    <p className="num text-sm text-muted-foreground">{formatEthiopianDate(line.expiryDate, locale)}</p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="lg"
                  aria-label={t("remove", { name: itemName(line.item.names, locale) })}
                  onClick={() => setLines((list) => list.filter((l) => l.key !== line.key))}
                >
                  <Trash2 className="size-5" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {ordering ? (
        <div className="grid gap-1.5">
          <Label htmlFor="expected">{tOrders("expected")}</Label>
          <Input
            id="expected"
            type="date"
            className="num"
            min={today}
            aria-describedby="expected-note"
            value={expectedDate}
            onChange={(e) => setExpectedDate(e.target.value)}
          />
          <p id="expected-note" className="num text-sm text-muted-foreground">
            {expectedDate ? formatEthiopianDate(expectedDate, locale) : tOrders("expectedHint")}
          </p>
        </div>
      ) : null}

      <p aria-live="polite" className={cn("text-sm font-semibold text-expiry-red", !error && "sr-only")}>
        {error}
      </p>

      <Button type="button" size="lg" className="w-full" disabled={pending} aria-busy={pending} onClick={submit}>
        {ordering ? tOrders("submit") : t("submit")}
      </Button>
    </div>
  );
}
