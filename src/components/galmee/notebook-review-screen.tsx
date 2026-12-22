"use client";

import { useState } from "react";
import { AlertTriangle, Check, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ExtractedRow } from "@/lib/galmee/notebook-extract";
import type { ImportKind } from "@/lib/galmee/notebook-import";
import {
  confirmRows,
  editRow,
  isBlocking,
  markChecked,
  needsLook,
  reviewStrings,
  reviewSummary,
  setIncluded,
  startReview,
  type ConfirmRow,
  type ReviewRow,
} from "@/lib/galmee/notebook-review";
import { cn } from "@/lib/utils";

/**
 * Review of one notebook page: the photo stays in view (sticky on phones, beside the lines on wide screens) while
 * the owner fixes, leaves out or ticks every line. Confirm is offered only when nothing blocks and nothing is
 * left to check; what confirming does is up to the caller (`onConfirm`).
 */
export function NotebookReviewScreen({
  lang,
  kind,
  photoUrl,
  rows: initial,
  onConfirm,
  busy = false,
}: {
  lang: string;
  kind: ImportKind;
  photoUrl: string;
  rows: ExtractedRow[];
  onConfirm: (rows: ConfirmRow[]) => void;
  busy?: boolean;
}) {
  const t = reviewStrings(lang);
  const [rows, setRows] = useState<ReviewRow[]>(() => startReview(initial, kind));
  const s = reviewSummary(rows);
  const total = kind === "stock_count" ? String(s.total) : (s.total / 100).toLocaleString("en-US", { minimumFractionDigits: 2 });

  return (
    <div className="grid gap-4 md:grid-cols-2 md:items-start">
      <div className="sticky top-0 z-10 bg-background pb-2 md:top-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- private photo through a short-lived signed URL */}
        <img src={photoUrl} alt="" className="max-h-[38vh] w-full rounded-md border object-contain md:max-h-[80vh]" />
      </div>

      <div className="grid gap-3">
        <ol className="grid gap-3">
          {rows.map((r) => (
            <li
              key={r.line}
              className={cn(
                "grid gap-2 rounded-md border p-3",
                !r.include && "border-dashed bg-muted/50",
                isBlocking(r) && "border-destructive",
                needsLook(r) && !isBlocking(r) && "border-amber-500",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">#{r.line}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setRows(setIncluded(rows, r.line, !r.include))}
                  disabled={busy}
                >
                  {r.include ? <X aria-hidden /> : <Undo2 aria-hidden />} {r.include ? t.leaveOut : t.putBack}
                </Button>
              </div>
              {r.include ? (
                <>
                  <div className="grid grid-cols-[1fr_7rem] gap-2">
                    <Input
                      aria-label={`#${r.line} name`}
                      value={r.name}
                      onChange={(e) => setRows(editRow(rows, r.line, { name: e.target.value }, kind))}
                      className="h-12 text-base"
                      disabled={busy}
                    />
                    <Input
                      aria-label={`#${r.line} amount`}
                      inputMode="decimal"
                      value={r.valueText}
                      onChange={(e) => setRows(editRow(rows, r.line, { valueText: e.target.value }, kind))}
                      className="h-12 text-right text-base tabular-nums"
                      disabled={busy}
                    />
                  </div>
                  {kind === "customer_balances" ? (
                    <Input
                      aria-label={`#${r.line} phone`}
                      inputMode="tel"
                      value={r.phoneText}
                      placeholder="+2519…"
                      onChange={(e) => setRows(editRow(rows, r.line, { phoneText: e.target.value }, kind))}
                      className="h-11 text-base"
                      disabled={busy}
                    />
                  ) : null}
                  {r.dateText ? <p className="text-sm text-muted-foreground">{r.dateText}</p> : null}
                  {r.flags.length > 0 && (isBlocking(r) || needsLook(r)) ? (
                    <ul className="grid gap-1 text-sm">
                      {r.flags.map((f) => (
                        <li key={f} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {t.flags[f]}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {needsLook(r) && !isBlocking(r) ? (
                    <Button size="sm" variant="outline" onClick={() => setRows(markChecked(rows, r.line))} disabled={busy}>
                      <Check aria-hidden /> {t.checked}
                    </Button>
                  ) : null}
                </>
              ) : (
                <p className="line-through">{r.name || "—"} {r.valueText}</p>
              )}
            </li>
          ))}
        </ol>

        <div className="sticky bottom-0 grid gap-2 border-t bg-background py-3">
          <p className="flex justify-between font-semibold tabular-nums">
            <span>{s.included}</span>
            <span>{total}</span>
          </p>
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {s.blocking > 0 ? t.blocking(s.blocking) : s.toLook > 0 ? t.toLook(s.toLook) : null}
          </p>
          <Button size="lg" disabled={!s.canConfirm || busy} onClick={() => onConfirm(confirmRows(rows))}>
            {t.confirm(s.included)}
          </Button>
        </div>
      </div>
    </div>
  );
}
