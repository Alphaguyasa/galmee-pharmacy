"use client";

import { useState, useSyncExternalStore } from "react";
import { BookCheck, FlaskConical, X } from "lucide-react";
import { bookStrings, realBookSeenKey, type BookKind } from "@/lib/galmee/book-kind";
import { cn } from "@/lib/utils";

function readSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    // Private mode or blocked storage: show the note; it simply comes back next time.
    return false;
  }
}

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/**
 * Says which book is open, under the header. The demo business always shows the
 * practice strip (it cannot be dismissed: that is the point). A real business shows
 * "this is your real book" for its first 7 days until someone taps "Got it" on that
 * phone. `kind` comes from `bookKind()` on the server; everything arrives as props, so
 * the file copies between apps unchanged.
 */
export function BookBanner({
  tenantId,
  kind,
  lang,
  className,
}: {
  tenantId: string;
  kind: BookKind | null;
  lang: string;
  className?: string;
}) {
  const key = realBookSeenKey(tenantId);
  // The server and the first client render treat the note as seen, so it appears only after
  // mounting (no hydration mismatch, and no flash for someone who dismissed it).
  const storedSeen = useSyncExternalStore(subscribeStorage, () => readSeen(key), () => true);
  const [dismissed, setDismissed] = useState(false);
  const t = bookStrings(lang);
  if (!kind) return null;

  if (kind.kind === "practice") {
    return (
      <div role="status" data-book="practice" className={cn("flex items-start gap-2 bg-warn/10 px-4 py-2.5 text-sm text-warn", className)}>
        <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          <span className="font-semibold">{t.practice}{t.stop}</span> <span className="text-foreground/80">{t.practiceHelp}</span>
        </p>
      </div>
    );
  }

  if (storedSeen || dismissed) return null;
  return (
    <div role="status" data-book="real" className={cn("flex items-start gap-2 bg-money-in/10 px-4 py-2 text-sm", className)}>
      <BookCheck className="mt-2.5 size-4 shrink-0 text-money-in" aria-hidden />
      <p className="flex-1 py-2">
        <span className="font-semibold">{t.realNew}{t.stop}</span> <span className="text-foreground/80">{t.realNewHelp}</span>
      </p>
      <button
        type="button"
        onClick={() => {
          setDismissed(true);
          try {
            window.localStorage.setItem(key, "1");
          } catch {
            // Not remembered on this phone; hidden for now anyway.
          }
        }}
        className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md px-2 font-semibold underline-offset-4 hover:underline"
      >
        <X className="size-4" aria-hidden />
        {t.dismiss}
      </button>
    </div>
  );
}
