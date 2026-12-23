"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cleanReason, voidStrings, type VoidProblem, type VoidResult } from "@/lib/galmee/repayment-void";

const choice =
  "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border bg-card px-3 py-2 has-checked:border-primary has-checked:bg-secondary has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50";

/**
 * Galmee kit: take back a repayment written down by mistake. `onVoid` is the app's server action (it calls
 * `repayment_void`); afterwards the customer opens again at `backHref`.
 */
export function RepaymentVoidForm({ lang, paymentId, backHref, readOnly = false, onVoid }: {
  lang: string; paymentId: string; backHref: string; readOnly?: boolean; onVoid: (paymentId: string, reason: string) => Promise<VoidResult>;
}) {
  const s = voidStrings(lang);
  const id = useId();
  const router = useRouter();
  const [picked, setPicked] = useState<number | null>(null);
  const [other, setOther] = useState("");
  const [problem, setProblem] = useState<VoidProblem | null>(null);
  const [pending, start] = useTransition();
  const OTHER = s.reasons.length;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const reason = cleanReason(picked === null ? null : picked === OTHER ? other : s.reasons[picked]);
    if (!reason) return setProblem("reason");
    setProblem(null);
    start(async () => {
      const r = await onVoid(paymentId, reason).catch((): VoidResult => ({ ok: false, problem: "generic" }));
      if (!r.ok) return setProblem(r.problem);
      router.replace(backHref);
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <fieldset className="grid gap-2" aria-describedby={problem ? `${id}-problem` : undefined}>
        <legend className="mb-2 font-semibold">{s.why}</legend>
        {[...s.reasons, s.other].map((label, i) => (
          <label key={label} className={choice}>
            <input type="radio" name="reason" checked={picked === i} onChange={() => setPicked(i)} className="size-5 shrink-0 accent-primary" />
            <span className="min-w-0 break-words">{label}</span>
          </label>
        ))}
        {picked === OTHER ? <Input aria-label={s.why} maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} className="h-12" /> : null}
      </fieldset>
      {problem ? (
        <p id={`${id}-problem`} role="alert" className="rounded-md bg-urgent/10 p-3 font-semibold text-urgent">
          {s.problems[problem]}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending || readOnly} aria-busy={pending} className="h-auto min-h-12 whitespace-normal">
        {pending ? s.saving : s.save}
      </Button>
    </form>
  );
}
