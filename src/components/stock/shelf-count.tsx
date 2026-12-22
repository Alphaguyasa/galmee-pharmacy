"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Search } from "lucide-react";
import { saveShelfCount } from "@/actions/stock";
import { StatusBadge } from "@/components/galmee/status-badge";
import { BarcodeScanner } from "@/components/sell/barcode-scanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr, formatQty, itemName } from "@/lib/format";
import { parseQty } from "@/lib/medicine";
import { pickOnEnter } from "@/lib/sell-enter";
import { isCounted, loadDraft, storeDraft, summarizeCount, type CountBatch, type CountItem, type Draft } from "@/lib/shelf-count";

const SHOWN = 8;
type Notice = { tone: "ok" | "bad"; text: string };

/**
 * The count is blind: what the book says is shown only in the differences at the end, so nobody
 * copies the number instead of counting. Nothing changes in the stock until "Save".
 */
export function ShelfCount({ items, tenantId }: { items: CountItem[]; tenantId: string }) {
  const t = useTranslations("shelfCount");
  const tMedicine = useTranslations("medicine");
  const tStock = useTranslations("stock");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>({});
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<CountItem | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [showLeft, setShowLeft] = useState(false);
  const [pending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);

  // The saved draft exists only in the browser, so it is read after the first paint.
  useEffect(() => {
    const id = requestAnimationFrame(() => setDraft(loadDraft(tenantId)));
    return () => cancelAnimationFrame(id);
  }, [tenantId]);

  const summary = useMemo(() => summarizeCount(items, draft), [items, draft]);
  const left = useMemo(() => items.filter((i) => !isCounted(i, draft)), [items, draft]);
  const find = (text: string) => {
    const needle = text.trim().toLowerCase();
    if (!needle) return [];
    return items.filter((i) => [i.names.en, i.names.am, i.names.om, i.sku].some((v) => v?.toLowerCase().includes(needle)));
  };
  const matches = find(query);
  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);
  const batchLabel = (b: CountBatch) =>
    [b.expiryDate ? t("expires", { date: formatEthiopianDate(b.expiryDate, locale) }) : null, b.batchNo ? tMedicine("batchNo", { no: b.batchNo }) : null]
      .filter(Boolean)
      .join(" · ") || tMedicine("noBatchNo");

  function update(next: Draft) {
    setDraft(next);
    storeDraft(tenantId, next);
  }

  function choose(item: CountItem) {
    setOpen(item);
    setQuery("");
    setNotice(null);
    setTyped(Object.fromEntries(item.batches.flatMap((b) => (draft[b.id]?.book === b.qty ? [[b.id, String(draft[b.id].found)]] : []))));
    requestAnimationFrame(() => {
      firstRef.current?.focus();
      firstRef.current?.scrollIntoView({ block: "center" });
    });
  }

  function byCode(code: string) {
    const pick = pickOnEnter(code, find(code), () => true);
    if (pick.kind === "add") choose(pick.item);
    else if (pick.kind === "not_found") setNotice({ tone: "bad", text: t("notFound", { code: code.trim() }) });
    else setQuery(code.trim());
  }

  function record(e: React.FormEvent) {
    e.preventDefault();
    if (!open) return;
    const next = { ...draft };
    for (const b of open.batches) {
      const found = parseQty(typed[b.id] ?? "");
      if (found === null) return setNotice({ tone: "bad", text: t("errorQty") });
      next[b.id] = { itemId: open.id, book: b.qty, found };
    }
    update(next);
    setNotice({ tone: "ok", text: t("counted", { name: itemName(open.names, locale) }) });
    setOpen(null);
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  function save() {
    setNotice(null);
    const lines = summary.differences.map((d) => ({ itemId: d.item.id, batchId: d.batch.id, expectedQty: d.batch.qty, newQty: d.found }));
    startTransition(async () => {
      const result = await saveShelfCount({ lines }).catch(() => ({ ok: false, code: "generic", saved: [] as string[] }) as const);
      // A saved batch now says what was counted; anything refused stays as it is, to be counted again.
      const next = { ...draft };
      for (const id of result.saved) if (next[id]) next[id] = { ...next[id], book: next[id].found };
      const count = result.saved.length;
      if (result.ok) setNotice({ tone: "ok", text: t("saved", { count }) });
      else {
        const text =
          result.code === "forbidden"
            ? tMedicine("errorForbidden")
            : t(result.code === "changed" ? "someChanged" : "errorSave", { count });
        setNotice({ tone: "bad", text });
      }
      storeDraft(tenantId, next);
      // Together with the fresh stock, so a saved batch never flashes as "count again".
      startTransition(() => {
        setDraft(next);
        router.refresh();
      });
    });
  }

  return (
    <div className="grid gap-5">
      <p className="num font-semibold" data-progress>
        {t("progress", { done: summary.countedItems, total: items.length })}
      </p>

      <section className="grid gap-2" aria-label={t("searchLabel")}>
        <form
          role="search"
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) byCode(query);
          }}
        >
          <Label htmlFor="count-search" className="sr-only">
            {t("searchLabel")}
          </Label>
          <Input
            id="count-search"
            ref={searchRef}
            type="search"
            value={query}
            maxLength={80}
            autoComplete="off"
            spellCheck={false}
            placeholder={tStock("searchPlaceholder")}
            onChange={(e) => {
              setQuery(e.target.value);
              setNotice(null);
            }}
          />
          <Button type="submit" variant="outline" size="lg" className="shrink-0" aria-label={tStock("searchButton")}>
            <Search className="size-5" aria-hidden />
          </Button>
        </form>
        <BarcodeScanner onCode={byCode} />
        {query.trim() ? (
          matches.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noMatch")}</p>
          ) : (
            <ItemButtons items={matches.slice(0, SHOWN)} draft={draft} locale={locale} done={t("doneBadge")} onChoose={choose} />
          )
        ) : null}
      </section>

      <p
        role="status"
        className={
          notice ? (notice.tone === "ok" ? "text-sm font-semibold text-money-in" : "text-sm font-semibold text-urgent") : "sr-only"
        }
      >
        {notice?.text ?? ""}
      </p>

      {open ? (
        <form onSubmit={record} className="grid gap-4 rounded-md border bg-card p-3" aria-labelledby="count-item">
          <h2 id="count-item" className="text-lg font-bold break-words">
            {itemName(open.names, locale)}
          </h2>
          {open.batches.map((b, index) => (
            <div key={b.id} className="grid gap-1.5">
              <Label htmlFor={`count-${b.id}`} className="num">
                {batchLabel(b)}
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id={`count-${b.id}`}
                  ref={index === 0 ? firstRef : undefined}
                  className="num max-w-40"
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={11}
                  value={typed[b.id] ?? ""}
                  onChange={(e) => {
                    setTyped((v) => ({ ...v, [b.id]: e.target.value }));
                    setNotice(null);
                  }}
                />
                <span className="text-sm text-muted-foreground">{unitLabel(open.unit)}</span>
              </div>
            </div>
          ))}
          <p className="text-sm text-muted-foreground">{t("zeroHint")}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="lg">
              {t("record")}
            </Button>
            <Button type="button" size="lg" variant="ghost" onClick={() => setOpen(null)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      {summary.stale.length > 0 ? (
        <section className="grid gap-2" aria-labelledby="count-again">
          <h2 id="count-again" className="text-lg font-bold">
            {t("againTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("againHint")}</p>
          <ItemButtons
            items={[...new Map(summary.stale.map((s) => [s.item.id, s.item])).values()]}
            draft={draft}
            locale={locale}
            done={t("doneBadge")}
            onChoose={choose}
          />
        </section>
      ) : null}

      {summary.countedItems > 0 ? (
        <section className="grid gap-3" aria-labelledby="count-differences">
          <h2 id="count-differences" className="text-lg font-bold">
            {t("differences")}
          </h2>
          {summary.differences.length === 0 ? (
            <p className="text-muted-foreground">{t("noDifferences")}</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3">
                <div className="grid content-start gap-1 rounded-md border bg-card p-3">
                  <dt className="text-sm">{t("short")}</dt>
                  <dd className="num text-lg font-bold [overflow-wrap:anywhere] text-urgent">{formatBirr(summary.shortValue, locale)}</dd>
                </div>
                <div className="grid content-start gap-1 rounded-md border bg-card p-3">
                  <dt className="text-sm">{t("over")}</dt>
                  <dd className="num text-lg font-bold [overflow-wrap:anywhere]">{formatBirr(summary.overValue, locale)}</dd>
                </div>
              </dl>
              <ul className="divide-y rounded-md border bg-card">
                {summary.differences.map((d) => (
                  <li key={d.batch.id}>
                    <button
                      type="button"
                      onClick={() => choose(d.item)}
                      className="flex w-full items-start gap-3 p-3 text-left hover:bg-band focus-visible:bg-band focus-visible:outline-none"
                    >
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="font-semibold break-words">{itemName(d.item.names, locale)}</span>
                        <span className="num text-sm break-words text-muted-foreground">{batchLabel(d.batch)}</span>
                        <span className="num text-sm">{t("bookShelf", { book: formatQty(d.batch.qty), found: formatQty(d.found) })}</span>
                      </span>
                      <span className="grid shrink-0 justify-items-end gap-0.5">
                        <span className={`num font-semibold ${d.diff < 0 ? "text-urgent" : ""}`}>
                          {d.diff > 0 ? "+" : "−"}
                          {formatQty(Math.abs(d.diff))}
                        </span>
                        <span className="num text-sm text-muted-foreground">{formatBirr(Math.abs(d.value), locale)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {summary.differences.length > 0 ? (
            <Button type="button" size="lg" className="h-auto min-h-12 w-full whitespace-normal" disabled={pending} aria-busy={pending} onClick={save}>
              {t("save", { count: summary.differences.length })}
            </Button>
          ) : (
            <Button type="button" size="lg" variant="outline" onClick={() => update({})}>
              {t("finish")}
            </Button>
          )}
        </section>
      ) : null}

      {left.length > 0 ? (
        <section className="grid gap-2">
          <Button type="button" variant="outline" aria-expanded={showLeft} className="justify-self-start" onClick={() => setShowLeft((v) => !v)}>
            {t("left", { count: left.length })}
          </Button>
          {showLeft ? <ItemButtons items={left} draft={draft} locale={locale} done={t("doneBadge")} onChoose={choose} /> : null}
        </section>
      ) : null}
    </div>
  );
}

function ItemButtons({
  items,
  draft,
  locale,
  done,
  onChoose,
}: {
  items: CountItem[];
  draft: Draft;
  locale: Locale;
  done: string;
  onChoose: (item: CountItem) => void;
}) {
  return (
    <ul className="divide-y rounded-md border bg-card">
      {items.map((i) => (
        <li key={i.id} className="[contain-intrinsic-size:auto_3rem] [content-visibility:auto]">
          <button
            type="button"
            onClick={() => onChoose(i)}
            className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-band focus-visible:bg-band focus-visible:outline-none"
          >
            <span className="min-w-0 break-words">{itemName(i.names, locale)}</span>
            {isCounted(i, draft) ? (
              <StatusBadge tone="ok" icon={CheckCircle2}>
                {done}
              </StatusBadge>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}
