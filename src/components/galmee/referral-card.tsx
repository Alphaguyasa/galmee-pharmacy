import { cn } from "@/lib/utils";
import { referralCardModel, type ReferralCardInput } from "@/lib/galmee/referral-card";

/**
 * The 58 mm referral card an owner hands out: code in large type, the free-month rule,
 * and how to ask for a demo. Prints through the receipt print rules (`printReceipt`
 * from print-receipt-button.tsx marks it; everything else hides), so one card per print.
 * Renders nothing when the business has no valid code yet.
 */
export function ReferralCard({ id, className, ...input }: ReferralCardInput & { id?: string; className?: string }) {
  const m = referralCardModel(input);
  if (!m) return null;
  return (
    <div
      id={id}
      lang={m.lang}
      data-width={58}
      className={cn("galmee-receipt receipt-58 mx-auto grid w-[58mm] max-w-full gap-1 border bg-white p-3 text-center text-black", className)}
    >
      <p className="text-lg font-bold">{m.brand}</p>
      <p className="text-[0.8125rem]">{m.tagline}</p>
      <hr className="my-1 border-t border-dashed border-black" />
      <p className="text-[0.8125rem]">{m.codeLabel}</p>
      <p className="num text-2xl font-bold tracking-wider">{m.code}</p>
      <p className="text-[0.8125rem] break-words">{m.rule}</p>
      {m.ask ? (
        <>
          <hr className="my-1 border-t border-dashed border-black" />
          <p className="text-[0.8125rem] font-semibold">{m.ask}</p>
          {m.demoText ? <p className="text-[0.8125rem] break-words">{m.demoText}</p> : null}
          {m.demoLink ? <p className="num text-[0.75rem] break-all">{m.demoLink}</p> : null}
          {m.phoneLine ? <p className="num text-[0.8125rem]">{m.phoneLine}</p> : null}
        </>
      ) : null}
    </div>
  );
}
