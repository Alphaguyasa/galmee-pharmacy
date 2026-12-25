"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { reauthStrings } from "@/lib/galmee/reauth";
import { Sheet } from "./sheet";

/**
 * "Type your password again" before a sensitive action. The app passes `confirm` (its server
 * action that signs in again with the session's own email) and what to do once it worked,
 * usually re-running the refused action.
 */
export function ReauthSheet({
  open,
  lang,
  onClose,
  onConfirmed,
  confirm,
}: {
  open: boolean;
  lang: string;
  onClose: () => void;
  onConfirmed: () => void;
  confirm: (password: string) => Promise<"ok" | "wrong" | "generic">;
}) {
  const s = reauthStrings(lang);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setPassword("");
    setError(null);
    onClose();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await confirm(password);
      if (result === "ok") {
        setPassword("");
        onConfirmed();
      } else setError(result === "wrong" ? s.wrong : s.generic);
    } catch {
      setError(s.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={close} title={s.title} closeLabel={s.close}>
      <form onSubmit={submit} className="grid gap-4" data-reauth>
        <p className="text-sm text-muted-foreground">{s.why}</p>
        <div className="grid gap-2">
          <Label htmlFor="reauth-password">{s.password}</Label>
          <Input
            id="reauth-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "reauth-error" : undefined}
            className="h-12 text-base"
            required
          />
        </div>
        {error ? (
          <p id="reauth-error" role="alert" className="text-sm font-semibold text-destructive">
            {error}
          </p>
        ) : null}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
          <Button type="button" variant="outline" size="lg" onClick={close}>
            {s.cancel}
          </Button>
          <Button type="submit" size="lg" disabled={busy || !password} aria-busy={busy}>
            <KeyRound aria-hidden />
            {busy ? s.checking : s.confirm}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
