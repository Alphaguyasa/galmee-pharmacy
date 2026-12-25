"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  canImport,
  importStrings,
  shrinkFile,
  uploadImportPhoto,
  type ImportClient,
  type ImportFailure,
  type ImportKind,
  type PhotoType,
} from "@/lib/galmee/notebook-import";
import { cn } from "@/lib/utils";

type Phase =
  | { at: "empty" }
  | { at: "shrinking" }
  | { at: "ready"; blob: Blob; type: PhotoType; url: string }
  | { at: "sending"; blob: Blob; type: PhotoType; url: string }
  | { at: "sent" }
  | { at: "error"; reason: ImportFailure | "not_an_image"; blob?: Blob; type?: PhotoType; url?: string };

const KINDS: ImportKind[] = ["customer_balances", "stock_count"];

/**
 * Notebook camera: one page per photo. Opens the back camera on phones (file input with capture), shrinks the
 * photo on the phone, shows it for a last look, then uploads it and records an import draft.
 * The photo stays on the screen when sending fails, so the owner can press send again without retaking it.
 */
export function NotebookCapture({
  lang,
  role,
  tenantId,
  client,
  defaultKind = "customer_balances",
  kinds = KINDS,
  onSent,
}: {
  lang: string;
  role: string | null | undefined;
  tenantId: string;
  client: ImportClient;
  defaultKind?: ImportKind;
  /** Which page kinds to offer; with one kind the choice is not shown. */
  kinds?: ImportKind[];
  onSent?: (draftId: string, photoPath: string) => void;
}) {
  const t = importStrings(lang);
  const [kind, setKind] = useState<ImportKind>(defaultKind);
  const [phase, setPhase] = useState<Phase>({ at: "empty" });
  const input = useRef<HTMLInputElement>(null);
  const url = "url" in phase ? phase.url : undefined;

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  if (!canImport(role)) return <p className="rounded-md border border-dashed px-4 py-6 text-center">{t.ownerOnly}</p>;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setPhase({ at: "shrinking" });
    const r = await shrinkFile(file);
    if (!r.ok) return setPhase({ at: "error", reason: r.reason });
    setPhase({ at: "ready", blob: r.blob, type: r.type, url: URL.createObjectURL(r.blob) });
  }

  async function send() {
    if (!("blob" in phase) || !phase.blob || !phase.type || !phase.url) return;
    const { blob, type, url: keep } = phase;
    setPhase({ at: "sending", blob, type, url: keep });
    const r = await uploadImportPhoto({
      client,
      tenantId,
      kind,
      photo: blob,
      type,
      online: typeof navigator === "undefined" ? true : navigator.onLine,
    });
    if (r.ok) {
      URL.revokeObjectURL(keep);
      setPhase({ at: "sent" });
      onSent?.(r.draftId, r.path);
    } else {
      setPhase({ at: "error", reason: r.reason, blob, type, url: keep });
    }
  }

  function retake() {
    if (input.current) input.current.value = "";
    input.current?.click();
  }

  const busy = phase.at === "shrinking" || phase.at === "sending";

  return (
    <section className="grid gap-4" aria-labelledby="notebook-capture-title">
      <div className="grid gap-1">
        <h2 id="notebook-capture-title" className="text-lg font-semibold">
          {t.title}
        </h2>
        <p className="text-muted-foreground">{t.intro}</p>
      </div>

      {kinds.length > 1 ? (
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="mb-1 font-medium">{t.kindLabel}</legend>
          {kinds.map((k) => (
            <label
              key={k}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3",
                kind === k && "border-primary bg-band",
              )}
            >
              <input type="radio" name="notebook-kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-5" />
              <span>{t.kinds[k]}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void onFile(e.target.files?.[0])}
      />

      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- local object URL of the photo just taken
        <img src={url} alt="" className="max-h-[60vh] w-full rounded-md border object-contain" />
      ) : null}

      <p role="status" aria-live="polite" className={cn("min-h-6", phase.at === "error" && "text-destructive")}>
        {phase.at === "shrinking" ? t.shrinking : null}
        {phase.at === "sending" ? t.sending : null}
        {phase.at === "error" ? t.errors[phase.reason] : null}
      </p>

      {phase.at === "sent" ? (
        <div className="grid justify-items-center gap-2 rounded-md border px-4 py-6 text-center">
          <CheckCircle2 className="size-8 text-primary" aria-hidden />
          <p className="font-semibold">{t.sent}</p>
          <p className="text-muted-foreground">{t.sentHint}</p>
          <Button size="lg" className="mt-2 w-full" onClick={retake}>
            <Camera aria-hidden /> {t.another}
          </Button>
        </div>
      ) : url ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
          <Button size="lg" variant="outline" onClick={retake} disabled={busy}>
            <RotateCcw aria-hidden /> {t.retake}
          </Button>
          <Button size="lg" onClick={() => void send()} disabled={busy}>
            {t.send}
          </Button>
        </div>
      ) : (
        <Button size="lg" className="w-full" onClick={retake} disabled={busy}>
          <Camera aria-hidden /> {t.takePhoto}
        </Button>
      )}
    </section>
  );
}
