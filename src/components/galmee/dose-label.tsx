import { cn } from "@/lib/utils";
import { doseLabelModel, type DoseLabelData } from "@/lib/galmee/dose-label";

/**
 * The printed dose sticker, 58 mm wide: pharmacy name small, the instruction
 * sentence big, then patient, medicine, the note as typed, and the date.
 * No money on it. It uses the receipt print rules, so `printReceipt`
 * (components/galmee/print-receipt-button.tsx) prints it alone.
 */
export function DoseLabel({ data, id, className }: { data: DoseLabelData; id?: string; className?: string }) {
  const m = doseLabelModel(data);
  return (
    <div
      id={id}
      lang={m.lang}
      data-width={58}
      className={cn("galmee-receipt galmee-dose-label mx-auto w-[58mm] max-w-full border bg-white p-3 text-black", className)}
    >
      <p className="text-center text-xs break-words">{m.tenant}</p>
      <p className="mt-1 text-center text-lg leading-snug font-bold break-words">{m.sentence}</p>
      {m.note ? <p className="mt-1 text-center text-sm break-words">{m.note}</p> : null}
      <hr className="my-2 border-t border-dashed border-black" />
      <dl className="grid gap-0.5 text-[0.8125rem]">
        {m.rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-2">
            <dt className="shrink-0">{r.label}</dt>
            <dd className="text-right font-semibold break-words">{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="num mt-2 text-center text-xs">{m.footer}</p>
    </div>
  );
}
