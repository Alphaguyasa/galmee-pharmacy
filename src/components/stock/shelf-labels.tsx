"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Printer, Search } from "lucide-react";
import { BarcodeScanner } from "@/components/sell/barcode-scanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { printReceipt } from "@/components/galmee/print-receipt-button";
import { locales, type Locale } from "@/i18n/config";
import { itemName } from "@/lib/format";
import { itemByCode, LABEL_PAPERS, matchLabelItems, shelfLabels, type LabelItem, type LabelPaper } from "@/lib/shelf-labels";
import { cn } from "@/lib/utils";

const LANG_NAMES: Record<Locale, string> = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" };

/** Pick medicines, see their labels, print them alone on the receipt roll. */
export function ShelfLabelsScreen({ items, unpriced, initialLang }: { items: LabelItem[]; unpriced: number; initialLang: Locale }) {
  const t = useTranslations("shelfLabels");
  const id = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [note, setNote] = useState<string | null>(null);
  const [paper, setPaper] = useState<LabelPaper>("58");
  const [lang, setLang] = useState<Locale>(initialLang);

  const shown = useMemo(() => matchLabelItems(items, query), [items, query]);
  const labels = useMemo(() => shelfLabels(items, picked, lang), [items, picked, lang]);

  /** A scanned box goes straight onto the sheet, so a shelf is labelled by walking along it; an unknown code is searched. */
  function scanned(raw: string) {
    const hit = itemByCode(items, raw);
    if (hit) setPicked((prev) => new Set([...prev, hit.itemId]));
    setNote(hit ? t("scanned", { name: itemName(hit.names, lang) }) : null);
    setQuery(hit ? "" : raw.trim().slice(0, 80));
  }

  function toggle(itemId: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  if (items.length === 0) {
    return (
      <div className="grid gap-2">
        <p className="font-semibold">{t("empty")}</p>
        {unpriced > 0 ? <p className="text-sm text-muted-foreground">{t("unpriced", { count: unpriced })}</p> : null}
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      <div className="grid gap-3 print:hidden">

        <div className="grid gap-3 sm:grid-cols-2">
          <fieldset className="grid gap-1.5">
            <legend className="text-sm font-medium">{t("paperLabel")}</legend>
            <div className="grid grid-cols-2 gap-1 rounded-md border bg-card p-1">
              {LABEL_PAPERS.map((p) => (
                <label
                  key={p}
                  className="flex h-11 items-center justify-center rounded text-sm has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
                >
                  <input type="radio" name={`${id}-paper`} value={p} checked={paper === p} onChange={() => setPaper(p)} className="sr-only" />
                  {p === "58" ? t("paper58") : t("paper80")}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-lang`}>{t("langLabel")}</Label>
            <select
              id={`${id}-lang`}
              value={lang}
              onChange={(e) => setLang(e.target.value as Locale)}
              className="h-12 rounded-md border bg-background px-3 text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {locales.map((l) => (
                <option key={l} value={l} lang={l}>
                  {LANG_NAMES[l]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-q`}>{t("search")}</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id={`${id}-q`}
              type="search"
              className="pl-10"
              placeholder={t("searchPlaceholder")}
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // A scanner that types like a keyboard ends the code with Enter.
                if (e.key === "Enter" && !e.nativeEvent.isComposing) scanned(e.currentTarget.value);
              }}
            />
          </div>
        </div>
        <BarcodeScanner onCode={scanned} />
        <p role="status" className="text-sm font-semibold text-primary empty:hidden">{note}</p>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={shown.length === 0}
            onClick={() => setPicked((prev) => new Set([...prev, ...shown.map((i) => i.itemId)]))}
          >
            {t("pickShown")}
          </Button>
          <Button type="button" variant="ghost" disabled={picked.size === 0} onClick={() => setPicked(new Set())}>
            {t("clear")}
          </Button>
          <span role="status" className="text-sm text-muted-foreground">
            {t("picked", { count: picked.size })}
          </span>
        </div>
        {unpriced > 0 ? <p className="text-sm text-muted-foreground">{t("unpriced", { count: unpriced })}</p> : null}

        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noMatch")}</p>
        ) : (
          <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-md border">
            {shown.map((item) => (
              <li key={item.itemId}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50">
                  <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={picked.has(item.itemId)} onChange={() => toggle(item.itemId)} />
                  <span className="min-w-0 grow break-words">{itemName(item.names, lang)}</span>
                  <span className="num shrink-0 text-sm text-muted-foreground">{item.price.toFixed(2)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      <section aria-labelledby={`${id}-preview`} className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <h2 id={`${id}-preview`} className="font-semibold">{t("preview")}</h2>
          <Button type="button" size="lg" disabled={labels.length === 0} onClick={() => printReceipt(sheetRef.current)}>
            <Printer aria-hidden />
            {t("print")}
          </Button>
        </div>
        {labels.length === 0 ? (
          <p className="text-sm text-muted-foreground print:hidden">{t("previewEmpty")}</p>
        ) : (
          <div
            ref={sheetRef}
            lang={lang}
            data-width={paper}
            className={cn(
              "galmee-receipt galmee-shelf-labels mx-auto max-w-full border bg-white text-black",
              paper === "58" ? "w-[58mm]" : "receipt-80 w-[80mm]",
            )}
          >
            {labels.map((l) => (
              <div key={l.itemId} className="shelf-label border-b border-dashed border-black px-2 py-2 last:border-b-0">
                <p className={cn("leading-tight font-bold break-words", paper === "58" ? "text-base" : "text-lg")}>{l.name}</p>
                {l.englishName ? <p className="text-xs leading-tight break-words">{l.englishName}</p> : null}
                <div className="mt-1 flex items-end justify-between gap-2">
                  <p className={cn("num leading-none font-bold whitespace-nowrap", paper === "58" ? "text-2xl" : "text-3xl")}>{l.price}</p>
                  <p className="text-right text-xs">{l.perUnit}</p>
                </div>
                {l.sku ? <p className="num mt-0.5 text-[0.6875rem]">{l.sku}</p> : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
