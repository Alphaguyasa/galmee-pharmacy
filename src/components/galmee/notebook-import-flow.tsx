"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NotebookCapture } from "@/components/galmee/notebook-capture";
import { NotebookReviewScreen } from "@/components/galmee/notebook-review-screen";
import { addisDay, formatEthDay, type EthLang } from "@/lib/galmee/eth-calendar";
import { confirmDraft, confirmStrings, newConfirmRef, type ConfirmClient, type ConfirmSummary } from "@/lib/galmee/notebook-confirm";
import type { ExtractedRow } from "@/lib/galmee/notebook-extract";
import { IMPORT_BUCKET, type ImportClient } from "@/lib/galmee/notebook-import";
import { canRetryRead, readStrings, type ReadFailure, type WaitingPage } from "@/lib/galmee/notebook-read";
import type { ConfirmRow } from "@/lib/galmee/notebook-review";

type ImportBucket = ReturnType<ImportClient["storage"]["from"]>;

/** Browser Supabase client parts the whole flow uses (upload, signed photo link, confirm). */
export type NotebookFlowClient = ConfirmClient & {
  rpc: ImportClient["rpc"];
  storage: {
    from(bucket: string): ImportBucket & {
      createSignedUrl(path: string, expiresIn: number): Promise<{ data: { signedUrl: string } | null; error: unknown }>;
    };
  };
};

export type NotebookReadAction = (
  draftId: string,
) => Promise<{ ok: true; rows: ExtractedRow[]; needsReview: number } | { ok: false; reason: ReadFailure | "reading_off" }>;

type Step =
  | { at: "capture" }
  | { at: "reading"; draftId: string; path: string }
  | { at: "read_failed"; draftId: string; path: string; reason: ReadFailure | "reading_off" | "photo" }
  | { at: "review"; draftId: string; path: string; photoUrl: string; rows: ExtractedRow[]; confirming: boolean; error?: string }
  | { at: "done"; summary: ConfirmSummary };

/** Photo links are short-lived: long enough to check one page. */
const PHOTO_LINK_SECONDS = 15 * 60;

/**
 * Notebook camera, start to finish for customer credit: photograph a page, read it on the server, check every
 * line beside the photo, confirm the opening balances. Every step can fail without losing the page: the draft
 * stays saved, and the owner can read it again or take a new photo.
 */
export function NotebookImportFlow({
  lang,
  role,
  tenantId,
  client,
  read,
  waiting: initialWaiting = [],
}: {
  lang: string;
  role: string | null | undefined;
  tenantId: string;
  client: NotebookFlowClient;
  read: NotebookReadAction;
  /** Pages photographed earlier and not yet confirmed or removed (newest first). */
  waiting?: WaitingPage[];
}) {
  const t = readStrings(lang);
  const ethLang: EthLang = lang === "am" || lang === "om" ? lang : "en";
  const ct = confirmStrings(lang);
  const [step, setStep] = useState<Step>({ at: "capture" });
  // One reference per page confirm, kept across retries so a retry never posts twice.
  const confirmRef = useRef<string | null>(null);
  const [waiting, setWaiting] = useState<WaitingPage[]>(initialWaiting);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  /** Back to the camera; the page in hand stays in the waiting list. */
  function later(page: { draftId: string; path: string; rows: ExtractedRow[] | null }) {
    setWaiting((w) => [
      { id: page.draftId, photoPath: page.path, createdAt: new Date().toISOString(), rows: page.rows },
      ...w.filter((x) => x.id !== page.draftId),
    ]);
    setStep({ at: "capture" });
  }

  function drop(draftId: string) {
    setWaiting((w) => w.filter((x) => x.id !== draftId));
    setStep({ at: "capture" });
  }

  async function openReview(draftId: string, path: string, rows: ExtractedRow[]) {
    const link = await client.storage.from(IMPORT_BUCKET).createSignedUrl(path, PHOTO_LINK_SECONDS);
    if (!link.data?.signedUrl) return setStep({ at: "read_failed", draftId, path, reason: "photo" });
    confirmRef.current = newConfirmRef();
    setWaiting((w) => w.filter((x) => x.id !== draftId));
    setStep({ at: "review", draftId, path, photoUrl: link.data.signedUrl, rows, confirming: false });
  }

  async function remove(page: WaitingPage) {
    setBusyId(page.id);
    setListError(null);
    let ok = false;
    try {
      const r = await client.rpc("import_draft_discard", { p_id: page.id });
      ok = !r.error && r.data === true;
    } catch {
      ok = false;
    }
    if (ok) {
      // The photo is no longer needed; if removing it fails the page is still closed.
      await client.storage.from(IMPORT_BUCKET).remove([page.photoPath]).catch(() => undefined);
      setWaiting((w) => w.filter((x) => x.id !== page.id));
    } else {
      setListError(t.removeFailed);
    }
    setBusyId(null);
  }

  async function startRead(draftId: string, path: string) {
    setStep({ at: "reading", draftId, path });
    let r: Awaited<ReturnType<NotebookReadAction>>;
    try {
      r = await read(draftId);
    } catch {
      r = { ok: false, reason: "reader_failed" };
    }
    if (!r.ok) return setStep({ at: "read_failed", draftId, path, reason: r.reason });
    await openReview(draftId, path, r.rows);
  }

  async function confirm(rows: ConfirmRow[]) {
    if (step.at !== "review") return;
    const current = step;
    setStep({ ...current, confirming: true, error: undefined });
    const clientRef = confirmRef.current ?? (confirmRef.current = newConfirmRef());
    const r = await confirmDraft({ client, draftId: current.draftId, rows, clientRef });
    if (r.ok) {
      confirmRef.current = null;
      return setStep({ at: "done", summary: r });
    }
    setStep({ ...current, confirming: false, error: ct.failure(r) });
  }

  if (step.at === "capture") {
    return (
      <div className="grid gap-6">
        <NotebookCapture
          lang={lang}
          role={role}
          tenantId={tenantId}
          client={client}
          kinds={["customer_balances"]}
          onSent={(draftId, path) => void startRead(draftId, path)}
        />
        {waiting.length > 0 ? (
          <section className="grid gap-3" aria-labelledby="notebook-waiting-title">
            <h2 id="notebook-waiting-title" className="text-lg font-semibold">
              {t.waitingTitle}
            </h2>
            <ul className="grid gap-2">
              {waiting.map((page) => (
                <li key={page.id} className="grid gap-2 rounded-md border p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span>{page.rows ? t.waitingExtracted(page.rows.length) : t.waitingUploaded}</span>
                    <time className="num shrink-0 text-sm text-muted-foreground" dateTime={page.createdAt}>
                      {formatEthDay(addisDay(new Date(page.createdAt)), ethLang, false)}
                    </time>
                  </div>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
                    <Button
                      variant="outline"
                      className="h-auto min-h-11 whitespace-normal"
                      disabled={busyId !== null}
                      onClick={() => {
                        const rows = page.rows;
                        if (rows) void openReview(page.id, page.photoPath, rows);
                        else void startRead(page.id, page.photoPath);
                      }}
                    >
                      {page.rows ? t.checkLines : t.readNow}
                    </Button>
                    <Button variant="ghost" className="h-auto min-h-11 whitespace-normal" disabled={busyId !== null} onClick={() => void remove(page)}>
                      <Trash2 aria-hidden /> {t.remove}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <p role="status" aria-live="polite" className="min-h-6 text-destructive">
              {listError}
            </p>
          </section>
        ) : null}
      </div>
    );
  }

  if (step.at === "reading") {
    return (
      <div role="status" aria-live="polite" className="grid justify-items-center gap-2 rounded-md border px-4 py-8 text-center">
        <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
        <p className="font-semibold">{t.reading}</p>
        <p className="text-muted-foreground">{t.readingHint}</p>
      </div>
    );
  }

  if (step.at === "read_failed") {
    const retry = step.reason === "photo" || canRetryRead(step.reason);
    // A confirmed, removed or missing page does not go back to the waiting list.
    const gone = step.reason === "closed" || step.reason === "not_found";
    return (
      <div className="grid gap-3 rounded-md border px-4 py-6">
        <p role="alert" className="text-destructive">
          {step.reason === "photo" ? t.photoFailed : t.failures[step.reason]}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {retry ? (
            <Button size="lg" onClick={() => void startRead(step.draftId, step.path)}>
              <RotateCcw aria-hidden /> {t.tryAgain}
            </Button>
          ) : null}
          <Button size="lg" variant={retry ? "outline" : "default"} onClick={() => (gone ? drop(step.draftId) : later({ ...step, rows: null }))}>
            {t.anotherPage}
          </Button>
        </div>
      </div>
    );
  }

  if (step.at === "review") {
    return (
      <section className="grid gap-4" aria-labelledby="notebook-review-title">
        <div className="grid gap-1">
          <h2 id="notebook-review-title" className="text-lg font-semibold">
            {t.reviewTitle}
          </h2>
          <p className="text-muted-foreground">{t.reviewIntro}</p>
        </div>
        <NotebookReviewScreen
          key={step.draftId}
          lang={lang}
          kind="customer_balances"
          photoUrl={step.photoUrl}
          rows={step.rows}
          busy={step.confirming}
          onConfirm={(rows) => void confirm(rows)}
        />
        <p role="status" aria-live="polite" className={step.error ? "text-destructive" : "text-muted-foreground"}>
          {step.error ?? (step.confirming ? t.confirming : null)}
        </p>
        <Button size="lg" variant="outline" disabled={step.confirming} onClick={() => later(step)}>
          {t.anotherPage}
        </Button>
      </section>
    );
  }

  return (
    <div className="grid justify-items-center gap-2 rounded-md border px-4 py-6 text-center">
      <CheckCircle2 className="size-8 text-primary" aria-hidden />
      <p role="status" className="font-semibold">
        {ct.done(step.summary, (step.summary.totalSantim / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }))}
      </p>
      <Button size="lg" className="mt-2 w-full" onClick={() => setStep({ at: "capture" })}>
        {t.anotherPage}
      </Button>
    </div>
  );
}
