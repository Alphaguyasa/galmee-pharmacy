"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Minus, PauseCircle, Plus, Printer, Search, Trash2 } from "lucide-react";
import { findSellable, loadSellCatalogue, sell } from "@/actions/sales";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BarcodeScanner } from "./barcode-scanner";
import { MicButton } from "@/components/galmee/mic-button";
import { readSpokenSale } from "@/actions/voice";
import { CashGiven } from "@/components/galmee/cash-given";
import { CourseCalculator } from "./course-calculator";
import { HeldSales } from "./held-sales";
import { PaidNow, isPaidMethod, type PaidMethod } from "./paid-now";
import { rememberCourses, type Course } from "@/lib/course-memory";
import { WalkoutButton } from "@/components/walkouts/walkout-button";
import type { Locale } from "@/i18n/config";
import { formatBirr, formatQty, itemName } from "@/lib/format";
import type { SellableItemDTO } from "@/server/dal/sales";
import { useBilling } from "@/lib/galmee/use-billing";
import { getOffline } from "@/lib/offline";
import { loadCatalogue, saveCatalogue, searchCatalogue, type SellCatalogue } from "@/lib/sell-catalogue";
import { sendSaleOrQueue, type QueuedSaleResult, type SaleInput } from "@/lib/offline-sale";
import { pickOnEnter } from "@/lib/sell-enter";
import { parseAmount } from "@/lib/offline-repayment";
import { EMPTY, freshLines, MAX_HELD, readTill, saleTotal, writeTill, type HeldSale, type TillLine, type TillSale } from "@/lib/till-memory";

const PAYMENTS = ["cash", "telebirr", "cbe_birr", "bank", "credit"] as const;
type Payment = (typeof PAYMENTS)[number];
type CartLine = TillLine;
type SearchState = "idle" | "loading" | "done" | "error";

function blockReason(item: SellableItemDTO): "expiredStock" | "outOfStock" | "noPrice" | null {
  if (item.daysLeft !== null && item.daysLeft < 0) return "expiredStock";
  if (item.qtyOnHand <= 0) return "outOfStock";
  if (item.price <= 0) return "noPrice";
  return null;
}

export function SellForm({
  userId,
  customers,
  canOverride,
  partPayment = false,
  voice = false,
}: {
  /** Whose till this is: what is on it is remembered on the phone per login. */
  userId: string;
  customers: { id: string; name: string }[];
  /** Owners and managers may sell on credit past a customer's limit with a reason. */
  canOverride: boolean;
  /** A credit customer may pay part of the sale at once (the database can record it). */
  partPayment?: boolean;
  /** Show the hold-to-talk button (the deployment has voice switched on; each recording is capped per business). */
  voice?: boolean;
}) {
  const t = useTranslations("sell");
  const tCustomers = useTranslations("customers");
  const tStock = useTranslations("stock");
  const tReceipt = useTranslations("receipt");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SellableItemDTO[]>([]);
  const [searchState, setSearchState] = useState<SearchState>("idle");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payment, setPayment] = useState<Payment>("cash");
  const [customerId, setCustomerId] = useState("");
  // On credit: the part paid now, as typed, and how.
  const [paidText, setPaidText] = useState("");
  const [paidMethod, setPaidMethod] = useState<PaidMethod>("cash");
  // Same id on a retry, so a lost reply can never record the sale twice.
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  // Courses worked out with the calculator, per item, kept for the dose stickers of the sale.
  const [courses, setCourses] = useState<Record<string, Course>>({});
  // After an unanswered attempt the cart stays as sent: the sale may already be recorded.
  const [locked, setLocked] = useState(false);
  // Unpaid after the grace days: looking up prices and stock still works, recording does not.
  const readOnly = useBilling().locked;
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  // The sale just recorded, so its receipt is one tap away.
  const [lastSaleId, setLastSaleId] = useState<string | null>(null);
  // Result of the last scan, shown under the search box where the cashier is looking.
  const [scanNote, setScanNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  // A spoken sale only fills the search and the payment; the quantity waits here until the person picks the item.
  const [voiceBusy, setVoiceBusy] = useState(false);
  const voiceQty = useRef<number | null>(null);
  // Set when the database refused a credit sale for the limit: how far over, for this cart only.
  const [over, setOver] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestSearch = useRef(0);
  // Sales put aside while the customer fetches money or a prescription.
  const [held, setHeld] = useState<HeldSale[]>([]);
  // False until this phone's memory was read, so the empty first screen never overwrites it.
  const [remembered, setRemembered] = useState(false);
  // The phone's copy of the sellable list, for searching when the network drops.
  const catalogue = useRef<SellCatalogue | null>(null);
  // What to do with the sale on the till when a fresh list arrives (a remembered one may carry an old price).
  const onFreshList = useRef<(items: readonly SellableItemDTO[]) => void>(() => undefined);
  // Set while the results come from that copy: when its stock figures were taken.
  const [offlineAt, setOfflineAt] = useState<number | null>(null);

  // Keep the phone's copy fresh while online; fall back to the last one saved.
  useEffect(() => {
    let live = true;
    const fromPhone = () =>
      loadCatalogue()
        .then((c) => {
          if (live && c && !catalogue.current) catalogue.current = c;
        })
        .catch(() => {});
    void fromPhone();
    if (navigator.onLine)
      loadSellCatalogue()
        .then((items) => saveCatalogue(items))
        .then((c) => {
          if (!live) return;
          catalogue.current = c;
          onFreshList.current(c.items);
        })
        .catch(() => fromPhone());
    return () => {
      live = false;
    };
  }, []);

  /** Puts a remembered sale on the till, with the prices and stock of now unless it must be sent again as it was. */
  function putOnTill(sale: TillSale, at: number) {
    // A list older than the sale knows less than the sale itself.
    const list = !sale.unanswered && catalogue.current && catalogue.current.savedAt > at ? catalogue.current.items : null;
    setCart(sale.lines);
    setPayment((PAYMENTS as readonly string[]).includes(sale.payment) ? (sale.payment as Payment) : "cash");
    setCustomerId(customers.some((c) => c.id === sale.customerId) ? sale.customerId : "");
    setPaidText(sale.paidNow?.text ?? "");
    setPaidMethod(isPaidMethod(sale.paidNow?.method) ? sale.paidNow.method : "cash");
    setCourses(sale.courses);
    setClientRef(sale.clientRef);
    setLocked(sale.unanswered);
    setLastSaleId(null);
    clearOver();
    setMessage(sale.unanswered ? { tone: "error", text: t("unanswered") } : null);
    if (list) takeNow(sale.lines, list);
  }

  /** Brings lines to today's price and stock and says so when anything changed. */
  function takeNow(lines: readonly TillLine[], items: readonly SellableItemDTO[]) {
    const fresh = freshLines(lines, items);
    if (fresh.gone.length === 0 && !fresh.changed) return;
    setCart(fresh.lines);
    clearOver();
    setMessage({
      tone: "error",
      text: fresh.gone.length > 0 ? t("heldGone", { names: fresh.gone.map((l) => itemName(l.item.names, locale)).join(", ") }) : t("heldChanged"),
    });
  }

  const onTill = (unanswered: boolean): TillSale => ({ lines: cart, payment, customerId, paidNow: paidText ? { text: paidText, method: paidMethod } : undefined, clientRef, courses, unanswered });

  // What was on the till when this screen was left (a tap on Stock, a closed browser) comes back.
  useEffect(() => {
    let live = true;
    const start = async () => {
      let memory = EMPTY;
      try {
        memory = readTill(window.localStorage, userId, Date.now());
      } catch {
        // storage switched off in this browser
      }
      await Promise.resolve();
      if (!live) return;
      setHeld(memory.held);
      if (memory.current) putOnTill(memory.current, memory.at);
      setRemembered(true);
    };
    void start();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the till opens
  }, [userId]);

  useEffect(() => {
    if (!remembered) return;
    const paidNow = paidText ? { text: paidText, method: paidMethod } : undefined;
    const current = cart.length > 0 ? { lines: cart, payment, customerId, paidNow, clientRef, courses, unanswered: locked || pending } : null;
    try {
      writeTill(window.localStorage, userId, { current, held }, Date.now());
    } catch {
      // storage switched off in this browser
    }
  }, [remembered, userId, cart, payment, customerId, paidText, paidMethod, clientRef, courses, locked, pending, held]);

  useEffect(() => {
    onFreshList.current = (items) => {
      if (cart.length > 0 && !locked && !pending) takeNow(cart, items);
    };
  });

  function hold() {
    if (cart.length === 0 || locked || held.length >= MAX_HELD) return;
    setHeld((h) => [...h, { sale: onTill(false), at: Date.now() }]);
    reset();
    setLastSaleId(null);
    setMessage({ tone: "ok", text: t("heldDone") });
  }

  /** Opens a sale put aside; the one on the till takes its place. */
  function openHeld(index: number) {
    const next = held[index];
    if (!next || locked) return;
    const rest = held.filter((_, i) => i !== index);
    setHeld(cart.length > 0 ? [...rest, { sale: onTill(false), at: Date.now() }] : rest);
    putOnTill(next.sale, next.at);
  }

  /** Searches the phone's copy; false when there is none yet. */
  function searchOffline(value: string): SellableItemDTO[] | null {
    const c = catalogue.current;
    if (!c) return null;
    setOfflineAt(c.savedAt);
    return searchCatalogue(c.items, value);
  }

  async function find(value: string): Promise<SellableItemDTO[] | null> {
    if (!navigator.onLine) return searchOffline(value);
    try {
      const rows = await findSellable(value);
      setOfflineAt(null);
      return rows;
    } catch {
      return searchOffline(value);
    }
  }

  function onSearch(value: string) {
    setQuery(value);
    setScanNote(null);
    if (timer.current) clearTimeout(timer.current);
    const id = ++latestSearch.current;
    if (value.trim() === "") {
      setResults([]);
      setSearchState("idle");
      return;
    }
    setSearchState("loading");
    timer.current = setTimeout(async () => {
      const rows = await find(value);
      if (id !== latestSearch.current) return;
      if (rows === null) {
        setSearchState("error");
        return;
      }
      setResults(rows);
      setSearchState("done");
    }, 250);
  }

  // The reason box opens above the sticky total bar: bring it into view and put the cursor in it.
  useEffect(() => {
    if (over === null) return;
    reasonRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    reasonRef.current?.focus({ preventScroll: true });
  }, [over]);

  function clearOver() {
    setOver(null);
    setReason("");
  }

  function addToCart(item: SellableItemDTO) {
    setMessage(null);
    clearOver();
    const add = voiceQty.current ?? 1;
    voiceQty.current = null;
    setCart((lines) =>
      lines.some((l) => l.item.itemId === item.itemId)
        ? lines.map((l) => (l.item.itemId === item.itemId ? { ...l, qty: Math.min(l.qty + add, item.qtyOnHand) } : l))
        : [...lines, { item, qty: Math.max(1, Math.min(add, item.qtyOnHand)) }],
    );
    setQuery("");
    setResults([]);
    setSearchState("idle");
  }

  /** A scanned code that matches exactly one sellable medicine goes straight into the cart. */
  async function onScanned(code: string) {
    if (timer.current) clearTimeout(timer.current);
    const id = ++latestSearch.current;
    setScanNote(null);
    setQuery(code);
    setSearchState("loading");
    try {
      const rows = await find(code);
      if (id !== latestSearch.current) return;
      if (rows === null) throw new Error("no_catalogue");
      const exact = rows.filter((r) => r.sku !== null && r.sku.trim().toLowerCase() === code.toLowerCase());
      if (exact.length === 1 && blockReason(exact[0]) === null) {
        addToCart(exact[0]);
        setScanNote({ tone: "ok", text: t("scanAdded", { name: itemName(exact[0].names, locale) }) });
        return;
      }
      if (exact.length === 0 && rows.length === 0) {
        setResults([]);
        setSearchState("idle");
        setScanNote({ tone: "error", text: t("scanNotFound", { code }) });
        return;
      }
      // Several matches, or a blocked one: show them so the reason is visible.
      setResults(exact.length > 0 ? exact : rows);
      setSearchState("done");
    } catch {
      if (id === latestSearch.current) setSearchState("error");
    }
  }

  /** Enter in the search box: a keyboard-wedge scanner's code, or the only match, goes into the cart (see sell-enter). */
  async function onEnter(typed: string) {
    if (typed.trim() === "" || locked) return;
    if (timer.current) clearTimeout(timer.current);
    const id = ++latestSearch.current;
    setScanNote(null);
    setSearchState("loading");
    try {
      const rows = await find(typed.trim());
      if (id !== latestSearch.current) return;
      if (rows === null) throw new Error("no_catalogue");
      const pick = pickOnEnter(typed, rows, (r) => blockReason(r) === null);
      if (pick.kind === "add") {
        addToCart(pick.item);
        setScanNote({ tone: "ok", text: t("scanAdded", { name: itemName(pick.item.names, locale) }) });
      } else if (pick.kind === "not_found") {
        setResults([]);
        setSearchState("idle");
        setScanNote({ tone: "error", text: t("scanNotFound", { code: typed.trim() }) });
      } else {
        setResults(pick.items);
        setSearchState("done");
      }
    } catch {
      if (id === latestSearch.current) setSearchState("error");
    }
  }

  async function onSpoken(audio: Blob, seconds: number) {
    const form = new FormData();
    form.set("audio", audio);
    form.set("seconds", String(Math.round(seconds * 10) / 10));
    form.set("lang", locale);
    setVoiceBusy(true);
    setScanNote(null);
    try {
      const r = await readSpokenSale(form);
      if (!r.ok) {
        const key = r.reason === "unclear" ? "voiceUnclear" : r.reason === "over_cap" ? "voiceOverCap" : "voiceFailed";
        setScanNote({ tone: "error", text: t(key) });
        return;
      }
      onSearch(r.draft.item);
      voiceQty.current = r.draft.qty;
      if ((PAYMENTS as readonly string[]).includes(r.draft.method)) {
        setPayment(r.draft.method as Payment);
        clearOver();
      }
      setScanNote({ tone: "ok", text: t("voiceHeard", { qty: r.draft.qty, name: r.draft.item }) });
    } catch {
      setScanNote({ tone: "error", text: t("voiceFailed") });
    } finally {
      setVoiceBusy(false);
    }
  }

  function setQty(itemId: string, qty: number) {
    clearOver();
    setCart((lines) =>
      lines.map((l) => (l.item.itemId === itemId ? { ...l, qty: Math.min(Math.max(qty, 1), l.item.qtyOnHand) } : l)),
    );
  }

  function reset() {
    setCart([]);
    setCourses({});
    setPayment("cash");
    setCustomerId("");
    setPaidText("");
    setPaidMethod("cash");
    setClientRef(crypto.randomUUID());
    setLocked(false);
    clearOver();
  }

  /** Sends the sale through the offline queue; refreshes the screen when it landed at once. */
  async function queueSale(input: SaleInput): Promise<QueuedSaleResult> {
    const result = await sendSaleOrQueue(getOffline().engine, input);
    if (result !== "queued" && result.ok) router.refresh();
    return result;
  }

  // Display only: the database prices the sale and returns the total that is shown afterwards.
  const total = saleTotal(cart);

  function submit(withOverride = false) {
    setMessage(null);
    if (payment === "credit" && !customerId) {
      setMessage({ tone: "error", text: t("errorCustomer") });
      return;
    }
    const paidNow = partPayment && payment === "credit" && paidText.trim() !== "" ? parseAmount(paidText) : undefined;
    if (paidNow === null) {
      setMessage({ tone: "error", text: t("paidNow.wrong") });
      return;
    }
    if (paidNow !== undefined && paidNow >= total) {
      setMessage({ tone: "error", text: t("errorpaidInFull") });
      return;
    }
    const overrideReason = withOverride ? reason.trim() : undefined;
    if (overrideReason !== undefined && (overrideReason.length < 3 || overrideReason.length > 200)) {
      setMessage({ tone: "error", text: t("errorbadReason") });
      return;
    }
    startTransition(async () => {
      const input = {
        lines: cart.map((l) => ({ itemId: l.item.itemId, qty: l.qty })),
        payment,
        customerId: payment === "credit" ? customerId : undefined,
        clientRef,
        overrideReason,
        paidNow: paidNow === undefined ? undefined : { amount: paidNow, method: paidMethod },
      };
      // No network, or older sales still waiting: this one waits behind them, in order.
      const { engine } = getOffline();
      let result: QueuedSaleResult;
      if (!navigator.onLine || engine.getState().pending > 0) result = await queueSale(input);
      else {
        try {
          result = await sell(input);
        } catch {
          // The request got no answer. The same client_ref goes in the queue, so if the
          // server did record it, the replay is answered with that sale, not a second one.
          result = await queueSale(input);
        }
      }

      if (result === "queued") {
        reset();
        setLastSaleId(null);
        setMessage({ tone: "ok", text: t("queued") });
        return;
      }
      if (result.ok) {
        const inCart = new Set(cart.map((l) => l.item.itemId));
        rememberCourses(result.saleId, Object.fromEntries(Object.entries(courses).filter(([id]) => inCart.has(id))));
        reset();
        setLastSaleId(result.saleId);
        setMessage({ tone: "ok", text: t("recorded", { total: formatBirr(result.total, locale) }) });
        return;
      }
      if (result.code === "generic") setLocked(true);
      else setClientRef(crypto.randomUUID());
      const overLimit = result.code === "creditLimit" || result.code === "overrideNotPermitted";
      if (overLimit && result.amountOver !== undefined) {
        const amount = formatBirr(result.amountOver, locale);
        if (canOverride && result.code === "creditLimit") {
          setOver(result.amountOver);
          setMessage({ tone: "error", text: t("errorcreditLimitOwner", { amount }) });
        } else {
          clearOver();
          setMessage({ tone: "error", text: t("errorcreditLimitStaff", { amount }) });
        }
        return;
      }
      if (result.code !== "badReason") clearOver();
      setMessage({ tone: "error", text: t(`error${result.code}`) });
    });
  }

  // Nothing sellable for what the customer asked: offer to log it as a walk-out. One unsellable
  // listed item logs that item; no match (or several) logs the words that were typed.
  const typed = query.trim();
  const unsellable = results.filter((r) => { const b = blockReason(r); return b === "outOfStock" || b === "expiredStock"; });
  const walkout =
    searchState !== "done" || typed === "" || scanNote !== null || offlineAt !== null
      ? null
      : results.length === 0
        ? { key: `q:${typed}`, label: typed, itemId: undefined, displayName: typed }
        : unsellable.length === results.length
          ? unsellable.length === 1
            ? { key: `i:${unsellable[0].itemId}`, label: unsellable[0].names.en, itemId: unsellable[0].itemId, displayName: itemName(unsellable[0].names, locale) }
            : { key: `q:${typed}`, label: typed, itemId: undefined, displayName: typed }
          : null;

  // "/" goes to the search from anywhere on a computer, like the till's own scanner field; not while something is typed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable=true], dialog")) return;
      const field = document.getElementById("sell-search");
      if (!field) return;
      e.preventDefault();
      field.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const unitLabel = (unit: string) => (tStock.has(`units.${unit}`) ? tStock(`units.${unit}`) : unit);

  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      <section className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="sell-search">{t("searchLabel")}</Label>
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="sell-search"
              aria-keyshortcuts="/"
              className="pl-10"
              placeholder={t("searchPlaceholder")}
              autoComplete="off"
              spellCheck={false}
              value={query}
              enterKeyHint="search"
              onChange={(e) => {
                voiceQty.current = null; // typing replaces what was heard
                onSearch(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                void onEnter(e.currentTarget.value);
              }}
            />
          </div>
        </div>
        <BarcodeScanner disabled={locked} onCode={onScanned} />
        {voice ? (
          <MicButton
            labels={{ hold: t("voiceHold"), listening: t("voiceListening"), reading: t("voiceReading"), denied: t("voiceDenied") }}
            disabled={locked}
            busy={voiceBusy}
            onRecorded={(audio, seconds) => void onSpoken(audio, seconds)}
          />
        ) : null}
        <p
          aria-live="polite"
          className={`text-sm empty:hidden ${scanNote ? `font-semibold ${scanNote.tone === "ok" ? "text-primary" : "text-expiry-red"}` : "text-muted-foreground"}`}
        >
          {scanNote
            ? scanNote.text
            : searchState === "loading"
            ? t("searching")
            : searchState === "error"
              ? t("searchError")
              : searchState === "done" && results.length === 0
                ? t("noResults")
                : ""}
        </p>
        {offlineAt !== null && searchState === "done" ? (
          <p className="text-sm text-warn">
            {t("offlineSearch", {
              time: new Date(offlineAt).toLocaleTimeString(locale === "en" ? "en-GB" : locale, {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Africa/Addis_Ababa",
              }),
            })}
          </p>
        ) : null}
        {walkout ? <WalkoutButton key={walkout.key} label={walkout.label} itemId={walkout.itemId} displayName={walkout.displayName} /> : null}
        {results.length > 0 ? (
          <ul className="grid gap-2">
            {results.map((item) => {
              const blocked = blockReason(item);
              return (
                <li key={item.itemId}>
                  <button
                    type="button"
                    disabled={blocked !== null || locked}
                    onClick={() => addToCart(item)}
                    className="grid min-h-12 w-full gap-0.5 rounded-md border p-3 text-left hover:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-muted/60"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold">{itemName(item.names, locale)}</span>
                      <span className="num font-semibold whitespace-nowrap">{formatBirr(item.price, locale)}</span>
                    </span>
                    <span className={blocked === "expiredStock" ? "text-sm font-semibold text-expiry-red" : "text-sm text-muted-foreground"}>
                      {blocked
                        ? t(blocked)
                        : `${offlineAt !== null ? "~" : ""}${t("inStock", { qty: formatQty(item.qtyOnHand) })} · ${unitLabel(item.unit)}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <section aria-label={t("cartHeading")} className="grid gap-4 rounded-md border p-3">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h2 className="font-semibold">{t("cartHeading")}</h2>
          {cart.length > 0 && !locked && held.length < MAX_HELD ? (
            <Button type="button" variant="outline" size="sm" className="h-auto min-h-11 whitespace-normal" disabled={pending} onClick={hold}>
              <PauseCircle aria-hidden />
              {t("hold")}
            </Button>
          ) : null}
        </div>
        <HeldSales
          held={held}
          locale={locale}
          disabled={locked || pending}
          onOpen={openHeld}
          onDrop={(index) => setHeld((h) => h.filter((_, i) => i !== index))}
        />
        {cart.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("cartEmpty")}</p>
        ) : (
          <ul className="grid gap-3">
            {cart.map((line) => {
              const name = itemName(line.item.names, locale);
              return (
                <li key={line.item.itemId} className="grid gap-2 border-b pb-3 last:border-b-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{name}</span>
                    <span className="num whitespace-nowrap">{formatBirr((Math.round(line.item.price * 100) * line.qty) / 100, locale)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="outline" size="icon" aria-label={`${t("decrease")}: ${name}`} disabled={locked || line.qty <= 1} onClick={() => setQty(line.item.itemId, line.qty - 1)}>
                      <Minus className="size-5" aria-hidden />
                    </Button>
                    <Input
                      aria-label={`${t("qty")}: ${name}`}
                      className="num w-20 text-center"
                      inputMode="numeric"
                      autoComplete="off"
                      disabled={locked}
                      value={String(line.qty)}
                      onChange={(e) => {
                        const value = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
                        if (Number.isFinite(value)) setQty(line.item.itemId, value);
                      }}
                    />
                    <Button type="button" variant="outline" size="icon" aria-label={`${t("increase")}: ${name}`} disabled={locked || line.qty >= line.item.qtyOnHand} onClick={() => setQty(line.item.itemId, line.qty + 1)}>
                      <Plus className="size-5" aria-hidden />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="ml-auto" aria-label={`${t("remove")}: ${name}`} disabled={locked} onClick={() => { clearOver(); setCart((lines) => lines.filter((l) => l.item.itemId !== line.item.itemId)); }}>
                      <Trash2 className="size-5" aria-hidden />
                    </Button>
                  </div>
                  <CourseCalculator
                    unit={line.item.unit}
                    unitLabel={unitLabel(line.item.unit)}
                    tabletLabel={unitLabel("tablet")}
                    qtyOnHand={line.item.qtyOnHand}
                    disabled={locked}
                    onUse={(qty, course) => {
                      setQty(line.item.itemId, qty);
                      setCourses((c) => ({ ...c, [line.item.itemId]: course }));
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}

        <fieldset className="grid gap-1.5" disabled={locked}>
          <legend className="text-sm font-medium">{t("payment")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PAYMENTS.map((p) => (
              <label
                key={p}
                className="flex h-12 items-center justify-center rounded-md border text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
              >
                <input type="radio" name="payment" value={p} checked={payment === p} onChange={() => { setPayment(p); clearOver(); }} className="sr-only" />
                {p === "credit" ? t("credit") : tCustomers(`methods.${p}`)}
              </label>
            ))}
          </div>
        </fieldset>

        {payment === "credit" ? (
          customers.length === 0 ? (
            <p className="text-sm">
              {t("noCustomers")}{" "}
              <Link href="/customers/new" className="font-semibold underline">
                {t("addCustomer")}
              </Link>
            </p>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="sell-customer">{t("customer")}</Label>
              <select
                id="sell-customer"
                className="h-12 w-full rounded-md border bg-background px-3"
                disabled={locked}
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  clearOver();
                }}
              >
                <option value="">{t("chooseCustomer")}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )
        ) : null}

        {partPayment && payment === "credit" && customers.length > 0 && cart.length > 0 ? (
          <PaidNow
            total={total}
            text={paidText}
            method={paidMethod}
            disabled={locked}
            locale={locale}
            onText={(v) => { setPaidText(v); clearOver(); }}
            onMethod={setPaidMethod}
          />
        ) : null}

        {payment === "cash" && cart.length > 0 ? <CashGiven key={clientRef} total={total} lang={locale} birr={(n) => formatBirr(n, locale)} /> : null}

        {over !== null && canOverride && payment === "credit" ? (
          <div className="grid gap-2 rounded-md border border-owed/40 bg-owed/5 p-3">
            <p className="text-sm font-semibold text-owed">{t("overBy", { amount: formatBirr(over, locale) })}</p>
            <Label htmlFor="sell-override-reason">{t("overrideReasonLabel")}</Label>
            <textarea
              ref={reasonRef}
              id="sell-override-reason"
              className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              maxLength={200}
              aria-describedby="sell-override-hint"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p id="sell-override-hint" className="text-sm text-muted-foreground">
              {t("overrideReasonHint")}
            </p>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={pending || readOnly || reason.trim().length < 3}
              aria-busy={pending}
              onClick={() => submit(true)}
            >
              {t("sellAnyway")}
            </Button>
          </div>
        ) : null}

        {/* The money moment stays under the thumb: on phones this bar sticks just above the bottom nav. */}
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-3 -mb-3 grid gap-3 rounded-b-md border-t bg-card px-3 py-3 lg:static lg:mx-0 lg:mb-0 lg:border-t-0 lg:p-0">
          <div className="flex items-baseline justify-between gap-3 rounded-md bg-band px-3 py-2">
            <span className="font-semibold">{t("total")}</span>
            <span className="num text-[1.9375rem] leading-tight font-bold">{formatBirr(total, locale)}</span>
          </div>

          <p
            aria-live="polite"
            className={message ? `text-sm font-semibold ${message.tone === "ok" ? "text-money-in" : "text-owed"}` : "sr-only"}
          >
            {message?.text ?? ""}
          </p>

          {lastSaleId && message?.tone === "ok" ? (
            <Link href={`/sales/${lastSaleId}`} className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
              <Printer aria-hidden="true" />
              {tReceipt("openReceipt")}
            </Link>
          ) : null}

          {readOnly ? <p id="sell-read-only" className="rounded-md bg-urgent/10 p-3 text-sm font-semibold text-urgent">{t("errorlocked")}</p> : null}

          {/* Labels may wrap to two lines (Afaan Oromo ones are long): the row must never push the page wider than the phone. */}
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <Button type="button" variant="outline" size="lg" className="h-auto min-h-12 px-4 py-2 leading-tight whitespace-normal" disabled={pending || (cart.length === 0 && !locked)} onClick={() => { reset(); setMessage(null); }}>
              {t("clear")}
            </Button>
            <Button type="button" size="lg" className="h-auto min-h-12 py-2 leading-tight whitespace-normal" disabled={pending || readOnly || cart.length === 0} aria-busy={pending} aria-describedby={readOnly ? "sell-read-only" : undefined} onClick={() => submit()}>
              {t("confirm")}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
