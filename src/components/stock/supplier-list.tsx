"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Pencil, Phone } from "lucide-react";
import { addSupplier, saveSupplier } from "@/actions/stock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SupplierDetailDTO } from "@/server/dal/purchasing";
import { steadily } from "@/lib/galmee/steady";

type Draft = { name: string; phone: string; notes: string };
const byName = (a: SupplierDetailDTO, b: SupplierDetailDTO) => a.name.localeCompare(b.name);
const errorKey = {
  invalid: "errorName",
  duplicate: "errorDuplicate",
  forbidden: "errorForbidden",
  notFound: "errorNotFound",
  generic: "errorGeneric",
} as const;

function SupplierFields({ id, draft, onChange }: { id: string; draft: Draft; onChange: (d: Draft) => void }) {
  const t = useTranslations("suppliers");
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-name`}>{t("name")}</Label>
        <Input id={`${id}-name`} value={draft.name} maxLength={120} autoComplete="off" onChange={(e) => onChange({ ...draft, name: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-phone`}>{t("phone")}</Label>
        <Input
          id={`${id}-phone`}
          type="tel"
          inputMode="tel"
          className="num"
          value={draft.phone}
          maxLength={20}
          autoComplete="off"
          onChange={(e) => onChange({ ...draft, phone: e.target.value })}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-notes`}>{t("notes")}</Label>
        <Input
          id={`${id}-notes`}
          value={draft.notes}
          maxLength={300}
          placeholder={t("notesHint")}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })}
        />
      </div>
    </div>
  );
}

export function SupplierList({ initial }: { initial: SupplierDetailDTO[] }) {
  const t = useTranslations("suppliers");
  const [suppliers, setSuppliers] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ name: "", phone: "", notes: "" });
  const [adding, setAdding] = useState(initial.length === 0);
  const [newDraft, setNewDraft] = useState<Draft>({ name: "", phone: "", notes: "" });
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const replace = (s: SupplierDetailDTO) => setSuppliers((list) => list.map((x) => (x.id === s.id ? s : x)).sort(byName));

  function startEdit(s: SupplierDetailDTO) {
    setMessage(null);
    setEditing(s.id);
    setDraft({ name: s.name, phone: s.phone ?? "", notes: s.notes ?? "" });
  }

  function save(s: SupplierDetailDTO, changes: Partial<Draft> & { active?: boolean }) {
    setMessage(null);
    const next = {
      id: s.id,
      name: (changes.name ?? s.name).trim(),
      phone: (changes.phone ?? s.phone ?? "").trim() || undefined,
      notes: (changes.notes ?? s.notes ?? "").trim() || undefined,
      active: changes.active ?? s.active,
    };
    if (!next.name) return setMessage({ kind: "error", text: t("errorName") });
    startTransition(steadily(async () => {
      const result = await saveSupplier(next);
      if (result.ok) {
        replace(result.supplier);
        setEditing(null);
        setMessage({ kind: "ok", text: t("saved") });
      } else {
        setMessage({ kind: "error", text: t(errorKey[result.code]) });
      }
    }));
  }

  function create() {
    setMessage(null);
    if (!newDraft.name.trim()) return setMessage({ kind: "error", text: t("errorName") });
    startTransition(steadily(async () => {
      const result = await addSupplier({ name: newDraft.name, phone: newDraft.phone.trim() || undefined });
      if (!result.ok) return setMessage({ kind: "error", text: t(errorKey[result.code]) });
      const created: SupplierDetailDTO = { id: result.supplier.id, name: result.supplier.name, phone: newDraft.phone.trim() || null, notes: null, active: true };
      if (newDraft.notes.trim()) {
        const withNotes = await saveSupplier({ ...created, phone: created.phone ?? undefined, notes: newDraft.notes.trim() });
        setSuppliers((list) => [...list, withNotes.ok ? withNotes.supplier : created].sort(byName));
      } else {
        setSuppliers((list) => [...list, created].sort(byName));
      }
      setNewDraft({ name: "", phone: "", notes: "" });
      setAdding(false);
      setMessage({ kind: "ok", text: t("saved") });
    }));
  }

  const active = suppliers.filter((s) => s.active);
  const hidden = suppliers.filter((s) => !s.active);

  const row = (s: SupplierDetailDTO) =>
    editing === s.id ? (
      <li key={s.id} className="grid gap-3 p-3">
        <SupplierFields id={s.id} draft={draft} onChange={setDraft} />
        <div className="flex flex-wrap gap-2">
          <Button size="lg" disabled={pending} onClick={() => save(s, draft)}>
            {t("save")}
          </Button>
          <Button size="lg" variant="outline" disabled={pending} onClick={() => setEditing(null)}>
            {t("cancel")}
          </Button>
        </div>
      </li>
    ) : (
      <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
        <div className="grid min-w-0 flex-1 basis-44 gap-0.5">
          <p className="font-semibold break-words">{s.name}</p>
          {s.phone ? (
            <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="num inline-flex min-h-11 w-fit items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline">
              <Phone className="size-4" aria-hidden />
              {/* The number stays in the link's name, so "tap 0911…" by voice finds it. */}
              <span className="sr-only">{t("call", { name: s.name })}: </span>
              <span dir="ltr">{s.phone}</span>
            </a>
          ) : null}
          {s.notes ? <p className="text-sm break-words text-muted-foreground">{s.notes}</p> : null}
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="lg" aria-label={t("edit", { name: s.name })} disabled={pending} onClick={() => startEdit(s)}>
            <Pencil className="size-5" aria-hidden />
          </Button>
          <Button variant="outline" size="lg" disabled={pending} onClick={() => save(s, { active: !s.active })}>
            {s.active ? t("hide") : t("show")}
          </Button>
        </div>
      </li>
    );

  return (
    <div className="grid gap-5">
      <p aria-live="polite" className={message?.kind === "error" ? "text-sm font-semibold text-destructive" : "text-sm"}>
        {message?.text}
      </p>

      {adding ? (
        <section className="grid gap-3 rounded-md border bg-card p-4">
          <h2 className="font-semibold">{t("add")}</h2>
          <SupplierFields id="new-supplier" draft={newDraft} onChange={setNewDraft} />
          <div className="flex flex-wrap gap-2">
            <Button size="lg" disabled={pending} onClick={create}>
              {t("save")}
            </Button>
            {suppliers.length > 0 ? (
              <Button size="lg" variant="outline" disabled={pending} onClick={() => setAdding(false)}>
                {t("cancel")}
              </Button>
            ) : null}
          </div>
        </section>
      ) : (
        <Button size="lg" variant="outline" className="w-fit" onClick={() => setAdding(true)}>
          {t("add")}
        </Button>
      )}

      {active.length > 0 ? <ul className="divide-y rounded-md border bg-card">{active.map(row)}</ul> : !adding ? <p>{t("empty")}</p> : null}

      {hidden.length > 0 ? (
        <section className="grid gap-2">
          <h2 className="font-semibold">{t("hiddenHeading")}</h2>
          <ul className="divide-y rounded-md border bg-card text-muted-foreground">{hidden.map(row)}</ul>
        </section>
      ) : null}
    </div>
  );
}
