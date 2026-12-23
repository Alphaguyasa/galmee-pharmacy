"use client";

import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveLevels } from "@/actions/stock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatQty } from "@/lib/format";

export type LevelRow = { id: string; name: string; unit: string; level: number; kind: "none" | "low" | "high"; suggested: number; perWeek: number };

const read = (text: string) => (/^\d{1,6}([.,]\d{1,3})?$/.test(text.trim()) ? Number(text.trim().replace(",", ".")) : null);

/** The suggested levels, each to keep, change or leave out, and one button that saves them all. */
export function LevelList({ rows }: { rows: LevelRow[] }) {
  const t = useTranslations("levels");
  const id = useId();
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, String(r.suggested)])));
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const open = rows.filter((r) => !done.has(r.id));
  const chosen = open.filter((r) => !leftOut.has(r.id));

  function save() {
    const lines = chosen.map((r) => ({ itemId: r.id, expected: r.level, level: read(texts[r.id] ?? "") }));
    if (lines.some((l) => l.level === null)) return setMessage({ tone: "error", text: t("errorinvalid") });
    setMessage(null);
    startTransition(async () => {
      const result = await saveLevels({ lines }).catch(() => ({ ok: false, code: "generic", saved: [] as string[] }) as const);
      setDone((d) => new Set([...d, ...result.saved]));
      setMessage(
        result.ok ? { tone: "ok", text: t("saved", { count: result.saved.length }) } : { tone: "error", text: t(`error${result.code ?? "generic"}`) },
      );
    });
  }

  return (
    <div className="grid gap-4">
      {open.length > 0 ? (
        <>
          <p className="num font-semibold">{t("count", { count: open.length })}</p>
          <ul className="divide-y rounded-md border bg-card">
            {open.map((r) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-3 gap-y-1 p-3">
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-[var(--primary)]"
                    aria-label={`${t("include")}: ${r.name}`}
                    checked={!leftOut.has(r.id)}
                    disabled={pending}
                    onChange={(e) =>
                      setLeftOut((s) => {
                        const next = new Set(s);
                        if (e.target.checked) next.delete(r.id);
                        else next.add(r.id);
                        return next;
                      })
                    }
                  />
                  <span className="grid min-w-0">
                    <span className="font-semibold break-words">{r.name}</span>
                    <span className={r.kind === "high" ? "num text-sm text-muted-foreground" : "num text-sm font-semibold text-warn"}>
                      {t(`kind_${r.kind}`, { level: formatQty(r.level) })}
                    </span>
                    <span className="num text-sm text-muted-foreground">{t("pace", { qty: `${formatQty(r.perWeek)} ${r.unit}` })}</span>
                  </span>
                </label>
                <Input
                  id={`${id}-${r.id}`}
                  aria-label={t("field", { name: r.name })}
                  className="num text-right"
                  inputMode="decimal"
                  autoComplete="off"
                  disabled={pending || leftOut.has(r.id)}
                  aria-invalid={!leftOut.has(r.id) && read(texts[r.id] ?? "") === null ? true : undefined}
                  value={texts[r.id] ?? ""}
                  onChange={(e) => setTexts((s) => ({ ...s, [r.id]: e.target.value }))}
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p aria-live="polite" className={message ? `text-sm font-semibold ${message.tone === "ok" ? "text-money-in" : "text-owed"}` : "sr-only"}>
        {message?.text ?? ""}
      </p>
      {open.length > 0 ? (
        <Button type="button" size="lg" className="w-full" disabled={pending || chosen.length === 0} aria-busy={pending} onClick={save}>
          {t("save", { count: chosen.length })}
        </Button>
      ) : null}
    </div>
  );
}
