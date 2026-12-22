import { cn } from "@/lib/utils";
import { farmerCardModel, type FarmerCardFormat, type FarmerCardInput } from "@/lib/galmee/farmer-card";
import { ReceiptQr } from "./receipt-qr";

function Card({ input, format }: { input: FarmerCardInput; format: FarmerCardFormat }) {
  const m = farmerCardModel(input);
  if (!m) return null;
  const a6 = format === "a6";
  return (
    <article
      lang={m.lang}
      className={cn(
        "farmer-card grid content-start gap-1 text-center text-black",
        a6 ? "min-h-[140mm] gap-2 border p-[8mm]" : "border-b border-dashed border-black py-3 last:border-b-0",
      )}
    >
      <p className={cn("font-bold break-words", a6 ? "text-xl" : "text-base")}>{m.collector}</p>
      <p className={a6 ? "text-base" : "text-[0.8125rem]"}>{m.title}</p>
      <hr className="my-1 border-t border-dashed border-black" />
      <p className={cn("font-bold break-words", a6 ? "text-3xl" : "text-xl")}>{m.name}</p>
      {m.kebeleLine ? <p className={cn("break-words", a6 ? "text-lg" : "text-[0.8125rem]")}>{m.kebeleLine}</p> : null}
      <div className={a6 ? "my-3" : "my-2"}>
        <ReceiptQr value={m.code} size={a6 ? 200 : 128} label={m.qrLabel} />
      </div>
      <p className={a6 ? "text-base" : "text-[0.8125rem]"}>{m.numberLabel}</p>
      <p className={cn("num font-bold tracking-wider", a6 ? "text-4xl" : "text-2xl")}>{m.number}</p>
      {m.seasonLine ? <p className={a6 ? "text-base" : "text-[0.8125rem]"}>{m.seasonLine}</p> : null}
      <hr className="my-1 border-t border-dashed border-black" />
      <p className={a6 ? "text-base" : "text-[0.8125rem]"}>{m.hint}</p>
      <p className={cn("font-semibold", a6 ? "text-base" : "text-[0.8125rem]")}>{m.brand}</p>
    </article>
  );
}

/**
 * One or many farmer cards in one printable block (one card for a reprint, a whole kebele at season start).
 * `format="80"`: an 80 mm thermal strip, cards one after another with a dashed cut line between them.
 * `format="a6"`: one card per A6 page, to laminate at the photo shop. Prints through the receipt print rules
 * (`printReceipt(document.getElementById(id))` from print-receipt-button.tsx), so everything else on the page
 * hides. Cards without a valid code or number are left out; with none left the block renders nothing.
 */
export function FarmerCards({
  cards,
  format,
  id,
  className,
}: {
  cards: FarmerCardInput[];
  format: FarmerCardFormat;
  id?: string;
  className?: string;
}) {
  const valid = cards.filter((c) => farmerCardModel(c) !== null);
  if (valid.length === 0) return null;
  const a6 = format === "a6";
  return (
    <div
      id={id}
      data-width={a6 ? "a6" : 80}
      className={cn(
        "galmee-receipt mx-auto max-w-full bg-white text-black",
        a6 ? "receipt-a6 grid w-[105mm] gap-4" : "receipt-80 w-[80mm] border px-3",
        className,
      )}
    >
      {valid.map((c) => (
        <Card key={`${c.farmerNo}-${c.code}`} input={c} format={format} />
      ))}
    </div>
  );
}
