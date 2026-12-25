"use client";

import { useId, useRef, useState } from "react";
import { Check, Loader2, Phone, RotateCcw } from "lucide-react";
import { BirrInput } from "@/components/galmee/birr-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EthLang } from "@/lib/galmee/eth-calendar";
import {
  EMPTY_DRAFT,
  QUICK_ADD_STRINGS,
  addRow,
  draftFromEntry,
  firstErrorField,
  nameSeen,
  newClientRef,
  nextField,
  quickAddTotals,
  removeRow,
  retryRow,
  settleRow,
  validateQuickAdd,
  type QuickAddDraft,
  type QuickAddEntry,
  type QuickAddErrors,
  type QuickAddField,
  type QuickAddRow,
  type QuickAddSaveResult,
} from "@/lib/galmee/quick-add";

/**
 * Galmee kit: opening-balance quick-add loop. `onSave` is the app's server action (its own credit RPC, keyed on
 * `clientRef`); entries save in the background so the next one can be typed at once. `formatAmount` turns santim
 * into the app's money text.
 */
export function QuickAddLoop({
  lang,
  onSave,
  formatAmount,
}: {
  lang: EthLang;
  onSave: (entry: QuickAddEntry, clientRef: string) => Promise<QuickAddSaveResult>;
  formatAmount: (santim: number) => string;
}) {
  const s = QUICK_ADD_STRINGS[lang];
  const id = useId();
  const [draft, setDraft] = useState<QuickAddDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<QuickAddErrors>({});
  const [rows, setRows] = useState<QuickAddRow[]>([]);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const balanceRef = useRef<HTMLInputElement>(null);
  const totals = quickAddTotals(rows);
  const duplicateHint = nameSeen(rows, draft.name);

  function focus(field: QuickAddField) {
    (field === "name" ? nameRef : field === "phone" ? phoneRef : balanceRef).current?.focus();
  }

  function send(ref: string, entry: QuickAddEntry) {
    onSave(entry, ref)
      .catch((): QuickAddSaveResult => ({ ok: false, code: "offline" }))
      .then((result) => setRows((list) => settleRow(list, ref, result)));
  }

  function submit() {
    const checked = validateQuickAdd(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      const f = firstErrorField(checked.errors);
      if (f) focus(f);
      return;
    }
    const ref = newClientRef();
    setRows((list) => addRow(list, ref, checked.entry));
    setDraft(EMPTY_DRAFT);
    setErrors({});
    focus("name");
    send(ref, checked.entry);
  }

  function fixWithPhone(row: QuickAddRow) {
    setRows((list) => removeRow(list, row.ref));
    setDraft(draftFromEntry(row.entry));
    setErrors({});
    focus("phone");
  }

  function retry(row: QuickAddRow) {
    setRows((list) => retryRow(list, row.ref));
    send(row.ref, row.entry);
  }

  function fieldOf(el: HTMLInputElement): QuickAddField {
    const f = el.dataset.field;
    return f === "phone" || f === "balance" ? f : "name";
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const next = nextField(fieldOf(e.currentTarget));
    if (next) focus(next);
    else submit();
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const field = fieldOf(e.currentTarget);
    const value = e.currentTarget.value;
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((x) => (x[field] ? { ...x, [field]: undefined } : x));
  }

  const errText = (field: QuickAddField) => {
    const e = errors[field];
    if (!e) return null;
    if (e === "required") return s.required;
    return field === "phone" ? s.invalidPhone : s.invalidBalance;
  };
  const described = (field: QuickAddField) => (errors[field] ? `${id}-${field}-err` : undefined);

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-4 md:max-w-lg">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="font-semibold">
          {s.title}
        </h2>
        <p className="text-sm text-muted-foreground">{s.intro}</p>
      </div>

      <form
        noValidate
        className="grid gap-3 rounded-lg border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-name`}>{s.name}</Label>
          <Input
            ref={nameRef}
            data-field="name"
            id={`${id}-name`}
            value={draft.name}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            enterKeyHint="next"
            maxLength={80}
            autoFocus
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={described("name") ?? (duplicateHint ? `${id}-same` : undefined)}
          />
          {errText("name") ? (
            <p id={`${id}-name-err`} className="text-sm text-destructive">
              {errText("name")}
            </p>
          ) : duplicateHint ? (
            <p id={`${id}-same`} className="text-sm text-muted-foreground">
              {s.sameName}
            </p>
          ) : null}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-phone`}>{s.phone}</Label>
          <Input
            ref={phoneRef}
            data-field="phone"
            id={`${id}-phone`}
            value={draft.phone}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            enterKeyHint="next"
            placeholder={s.phoneHint}
            className="num"
            aria-invalid={errors.phone ? true : undefined}
            aria-describedby={described("phone")}
          />
          {errText("phone") ? (
            <p id={`${id}-phone-err`} className="text-sm text-destructive">
              {errText("phone")}
            </p>
          ) : null}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-balance`}>{s.balance}</Label>
          <BirrInput
            ref={balanceRef}
            data-field="balance"
            id={`${id}-balance`}
            value={draft.balance}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            enterKeyHint="done"
            unitLabel={s.unit}
            aria-invalid={errors.balance ? true : undefined}
            aria-describedby={described("balance")}
          />
          {errText("balance") ? (
            <p id={`${id}-balance-err`} className="text-sm text-destructive">
              {errText("balance")}
            </p>
          ) : null}
        </div>
        <Button type="submit" size="lg" className="min-h-12">
          {s.save}
        </Button>
      </form>

      <p role="status" aria-live="polite" className="text-sm font-medium empty:hidden">
        {totals.saved > 0 ? s.totals(totals.saved, formatAmount(totals.savedSantim)) : ""}
        {totals.saving > 0 ? `${totals.saved > 0 ? " · " : ""}${s.pending(totals.saving)}` : ""}
      </p>

      {rows.length > 0 ? (
        <ul aria-label={s.listLabel} className="grid divide-y rounded-lg border bg-card">
          {rows.map((r) => (
            <li key={r.ref} className="flex min-h-12 items-center gap-3 px-4 py-2">
              <span className="min-w-0 grow">
                <span className="block truncate font-medium">{r.entry.name}</span>
                {r.entry.phone ? <span className="num block text-sm text-muted-foreground">+{r.entry.phone}</span> : null}
                {r.state === "failed" && r.code ? <span className="block text-sm break-words text-destructive">{r.who ? `${r.who}: ` : ""}{s.failed[r.code]}</span> : null}
              </span>
              <span className="num shrink-0 text-right">{formatAmount(r.entry.amountSantim)}</span>
              {r.state === "saving" ? (
                <Loader2 className="size-5 shrink-0 animate-spin text-muted-foreground" aria-label={s.saving} role="img" />
              ) : r.state === "saved" ? (
                <Check className="size-5 shrink-0 text-primary" aria-label={s.saved} role="img" />
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 shrink-0"
                  onClick={() => (r.code === "duplicate_name" || r.code === "phone_of_other" ? fixWithPhone(r) : retry(r))}
                >
                  {r.code === "duplicate_name" || r.code === "phone_of_other" ? <Phone aria-hidden /> : <RotateCcw aria-hidden />}
                  {r.code === "duplicate_name" ? s.addPhone : r.code === "phone_of_other" ? s.correct : s.retry}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
