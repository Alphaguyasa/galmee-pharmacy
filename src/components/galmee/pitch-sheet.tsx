import { pitchSheet, type PitchTrade } from "@/lib/galmee/pitch";

/**
 * The A5 one-page pitch Alpha leaves at a counter: headline, the owner's problem, the notebook against Galmee,
 * price and the 10-minute offer, plus the business's referral code line when given. Black on white, A5 when
 * printed (the `.galmee-a5-sheet` print rules in globals.css hide everything else).
 */
export function PitchSheet({ trade, lang, code, id }: { trade: PitchTrade; lang: string; code?: string | null; id?: string }) {
  const s = pitchSheet(trade, lang, code);
  return (
    <article id={id} lang={s.lang} className="galmee-a5-sheet mx-auto grid w-full max-w-[148mm] gap-3 border bg-white p-6 text-black">
      <h1 className="text-xl leading-snug font-bold">{s.headline}</h1>
      <p className="leading-relaxed">{s.intro}</p>
      {s.groups.map((g) => (
        <section key={g.title} className="grid gap-1">
          <h2 className="font-semibold">{g.title}</h2>
          <ul className="list-disc space-y-1 pl-5 leading-relaxed">
            {g.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
      <p className="num border-y border-black py-2 font-semibold">{s.price}</p>
      <p className="leading-relaxed">{s.close}</p>
      {s.codeLine ? <p className="num rounded border border-dashed border-black p-2 text-center font-semibold">{s.codeLine}</p> : null}
    </article>
  );
}
