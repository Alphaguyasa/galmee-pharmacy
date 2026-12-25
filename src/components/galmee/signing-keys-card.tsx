"use client";

import { useState, useTransition } from "react";
import { History, KeyRound, RefreshCw, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { keyState, signingKeyStrings, sortSigningKeys, type SigningKeyRow } from "@/lib/galmee/signing-keys";
import { steadily } from "@/lib/galmee/steady";
import { ListRow, ListSheet } from "./list-row";
import { ReauthSheet } from "./reauth-sheet";
import { Sheet } from "./sheet";
import { StatusBadge } from "./status-badge";

type Result = { ok: true } | { ok: false; code: "forbidden" | "reauth" | "generic" };

/**
 * The owner's receipt-key card: the keys with their state, "Replace key" (planned change) and "Revoke"
 * (lost or leaked key; its receipts then verify as revoked). Both ask for the password again when
 * it is older than the re-auth window. The app passes its server actions; `formatDate` prints
 * a timestamp in the reader's calendar.
 */
export function SigningKeysCard({
  lang,
  keys,
  canManage,
  formatDate,
  onReplace,
  onRevoke,
  confirmPassword,
}: {
  lang: string;
  keys: SigningKeyRow[];
  canManage: boolean;
  formatDate: (iso: string) => string;
  onReplace: () => Promise<Result>;
  onRevoke: (keyId: string, reason: string) => Promise<Result>;
  confirmPassword: (password: string) => Promise<"ok" | "wrong" | "generic">;
}) {
  const s = signingKeyStrings(lang);
  const rows = sortSigningKeys(keys);
  const state = keyState(keys);
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState<"replace" | SigningKeyRow | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [retry, setRetry] = useState<(() => void) | null>(null);

  function run(action: () => Promise<Result>, done: string) {
    setMessage(null);
    startTransition(steadily(async () => {
      const result = await action();
      if (result.ok) {
        setAsking(null);
        setReason("");
        setMessage({ tone: "ok", text: done });
      } else if (result.code === "reauth") {
        setRetry(() => () => run(action, done));
      } else {
        setMessage({ tone: "error", text: result.code === "forbidden" ? s.notAllowed : s.error });
      }
    }));
  }

  return (
    <section aria-labelledby="signing-key-title" className="grid gap-3">
      <h2 id="signing-key-title" className="flex items-center gap-2 text-lg font-bold">
        <KeyRound className="size-5" aria-hidden />
        {s.title}
      </h2>
      <p className="text-sm text-muted-foreground">{s.intro}</p>
      {state === "none" ? <p className="rounded-md border bg-card p-3 text-sm">{s.none}</p> : null}
      {state === "replacing" ? <p className="rounded-md border bg-card p-3 text-sm">{s.replacing}</p> : null}
      {rows.length > 0 ? (
        <ListSheet>
          {rows.map((k) => (
            <ListRow
              key={k.key_id}
              title={<span className="num font-mono text-sm break-all">{k.key_id}</span>}
              sub={
                <>
                  <span>{s.made(formatDate(k.created_at))}</span>
                  {k.revoked_at ? <span>{s.revokedOn(formatDate(k.revoked_at))}{k.revoked_reason ? ` · ${k.revoked_reason}` : ""}</span> : null}
                </>
              }
              right={
                <div className="grid justify-items-end gap-2">
                  <StatusBadge tone={k.status === "active" ? "ok" : k.status === "revoked" ? "warn" : "neutral"} icon={k.status === "active" ? ShieldCheck : k.status === "revoked" ? ShieldOff : History}>{s.status[k.status]}</StatusBadge>
                  {canManage && k.status !== "revoked" ? (
                    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setAsking(k)} data-action="revoke">
                      <ShieldOff aria-hidden />
                      {s.revoke}
                    </Button>
                  ) : null}
                </div>
              }
            />
          ))}
        </ListSheet>
      ) : null}
      {canManage && state === "active" ? (
        <Button type="button" variant="outline" size="lg" className="justify-self-start" disabled={pending} onClick={() => setAsking("replace")}>
          <RefreshCw aria-hidden />
          {s.replace}
        </Button>
      ) : null}
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? "text-sm font-semibold text-destructive" : "text-sm font-semibold"}>
          {message.text}
        </p>
      ) : null}

      <Sheet
        open={asking !== null}
        onClose={() => {
          setAsking(null);
          setReason("");
        }}
        title={asking === "replace" ? s.replace : s.revoke}
        closeLabel={s.close}
      >
        {asking === "replace" ? (
          <div className="grid gap-4">
            <p>{s.replaceConfirm}</p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
              <Button type="button" variant="outline" size="lg" onClick={() => setAsking(null)}>
                {s.cancel}
              </Button>
              <Button type="button" size="lg" disabled={pending} aria-busy={pending} onClick={() => run(onReplace, s.replaced)}>
                {s.replaceYes}
              </Button>
            </div>
          </div>
        ) : asking ? (
          <div className="grid gap-4">
            <p>{s.revokeConfirm(asking.key_id)}</p>
            <div className="grid gap-2">
              <Label htmlFor="revoke-reason">{s.reason}</Label>
              <textarea
                id="revoke-reason"
                value={reason}
                maxLength={200}
                rows={2}
                onChange={(e) => setReason(e.target.value)}
                className="w-full min-w-0 rounded-md border border-input bg-card px-3 py-2 text-base"
              />
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
              <Button type="button" variant="outline" size="lg" onClick={() => setAsking(null)}>
                {s.cancel}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="lg"
                disabled={pending}
                aria-busy={pending}
                onClick={() => {
                  const keyId = asking.key_id;
                  const why = reason;
                  run(() => onRevoke(keyId, why), s.revoked);
                }}
              >
                {s.revokeYes}
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
      <ReauthSheet
        open={retry !== null}
        lang={lang}
        confirm={confirmPassword}
        onClose={() => setRetry(null)}
        onConfirmed={() => {
          const again = retry;
          setRetry(null);
          again?.();
        }}
      />
    </section>
  );
}
