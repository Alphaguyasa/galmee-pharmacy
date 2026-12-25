import { cn } from "@/lib/utils";
import { examPackModel, type ExamPackCell, type ExamPackInput, type ExamPackModel } from "@/lib/galmee/exam-pack";

type Label = { text: string; en: string | null };

/** A fixed label in the screen's language with its small English line (none when the screen is English). */
function Bi({ label, className }: { label: Label; className?: string }) {
  return (
    <span className={cn("block", className)}>
      {label.text}
      {label.en ? (
        <span lang="en" className="block text-[0.7rem] font-normal">
          {label.en}
        </span>
      ) : null}
    </span>
  );
}

function Mark({ cell }: { cell: ExamPackCell }) {
  return (
    <>
      <span aria-hidden="true" className={cn("text-base font-bold", cell.state === "missing" && "underline")}>
        {cell.mark}
      </span>
      <span className="sr-only">{cell.spoken}</span>
    </>
  );
}

function Header({ m }: { m: ExamPackModel }) {
  return (
    <header className="grid gap-0.5 text-center">
      <p className="text-lg font-bold break-words">{m.school}</p>
      {m.tinLine || m.phone ? <p className="num text-sm">{[m.tinLine, m.phone].filter(Boolean).join(" · ")}</p> : null}
      <p className="text-sm font-semibold">{m.examLine}</p>
      {m.officeLine ? <p className="text-sm">{m.officeLine}</p> : null}
    </header>
  );
}

/** The batch manifest: one row per student, ✓ / ✗ / W per requirement, ready column and a signature box. */
export function ExamManifest({ m, titleId }: { m: ExamPackModel; titleId: string }) {
  const { manifest: x } = m;
  return (
    <section className="exam-manifest grid min-w-0 gap-3" aria-labelledby={titleId}>
      <Header m={m} />
      <h2 id={titleId} className="text-center text-xl font-bold">
        <Bi label={x.title} />
      </h2>
      <div role="group" tabIndex={0} aria-labelledby={titleId} className="relative min-w-0 overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className="border border-black p-1 text-start align-bottom"><Bi label={x.cols.no} /></th>
              <th scope="col" className="border border-black p-1 text-start align-bottom"><Bi label={x.cols.name} /></th>
              <th scope="col" className="border border-black p-1 text-start align-bottom"><Bi label={x.cols.licenseClass} /></th>
              {x.requirements.map((r) => (
                <th key={r.id} scope="col" className="border border-black p-1 text-center align-bottom text-xs font-semibold break-words">
                  {r.name}
                </th>
              ))}
              <th scope="col" className="border border-black p-1 text-center align-bottom"><Bi label={x.cols.ready} /></th>
              <th scope="col" className="w-32 border border-black p-1 text-center align-bottom"><Bi label={x.cols.signature} /></th>
            </tr>
          </thead>
          <tbody>
            {x.rows.map((row) => (
              <tr key={row.no} className="break-inside-avoid">
                <td className="num border border-black p-1">{row.no}</td>
                <th scope="row" className="border border-black p-1 text-start font-semibold break-words">{row.name}</th>
                <td className="border border-black p-1 break-words">{row.licenseClass}</td>
                {row.cells.map((c, k) => (
                  <td key={x.requirements[k].id} className="border border-black p-1 text-center">
                    <Mark cell={c} />
                  </td>
                ))}
                <td className={cn("border border-black p-1 text-center", !row.ready && "font-bold")}>{row.readyText}</td>
                <td className="h-9 border border-black p-1" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 text-sm">
        <div>
          <p className="font-semibold">{x.totals}</p>
          <p>{x.legend}</p>
          <p>{m.printedLine}</p>
        </div>
        <div className="min-w-48 border-t border-black pt-1 text-center">
          <Bi label={x.registrar} />
        </div>
      </div>
    </section>
  );
}

/** One cover sheet per student: office intake fields, photo boxes, checklist, documents attached, signatures. */
export function ExamCoverSheet({ m, cover, titleId }: { m: ExamPackModel; cover: ExamPackModel["covers"][number]; titleId: string }) {
  return (
    <section className="exam-cover grid min-w-0 content-start gap-3" aria-labelledby={titleId}>
      <Header m={m} />
      <h2 id={titleId} className="text-center text-xl font-bold">
        <Bi label={cover.title} />
      </h2>
      <div className="flex flex-wrap gap-4">
        <dl className="grid min-w-[min(16rem,100%)] flex-1 gap-2 text-sm">
          {cover.fields.map((f) => (
            <div key={f.label.text} className="grid grid-cols-[minmax(8rem,auto)_minmax(0,1fr)] items-end gap-2">
              <dt className="font-semibold"><Bi label={f.label} /></dt>
              <dd className="min-h-6 border-b border-black break-words">{f.value}</dd>
            </div>
          ))}
        </dl>
        <div className="grid shrink-0 gap-1 text-center text-xs">
          <div className="flex gap-2">
            <div aria-hidden="true" className="h-[4cm] w-[3cm] border border-dashed border-black" />
            <div aria-hidden="true" className="h-[4cm] w-[3cm] border border-dashed border-black" />
          </div>
          <Bi label={cover.photos} />
        </div>
      </div>
      <div>
        <h3 className="text-base font-bold"><Bi label={cover.checklistTitle} /></h3>
        <ul className="mt-1 grid gap-1 text-sm">
          {cover.checklist.map((item) => (
            <li key={item.name} className="flex items-start gap-2 border-b border-dotted border-black py-1">
              <span className="w-6 shrink-0 text-center"><Mark cell={item.cell} /></span>
              <span className="min-w-0 flex-1 break-words">
                {item.name}
                {item.cell.note ? <span className="block text-xs">{item.cell.note}</span> : null}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm font-semibold">{cover.documents}</p>
        <p className={cn("text-sm", !cover.ready && "font-bold")}>{cover.readyText}</p>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-6 text-center text-sm">
        {cover.signatures.map((s) => (
          <div key={s.text} className="border-t border-black pt-1">
            <Bi label={s} />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The exam-day pack in one printable block: the manifest (A4 landscape), then a cover sheet per student
 * (A4 portrait, one page each). `parts` prints only one of them. Print with
 * `printReceipt(document.getElementById(id))`; the `.galmee-exam-pack` print rules hide the rest of the page.
 */
export function ExamPack({
  id,
  parts = "all",
  className,
  ...input
}: ExamPackInput & { id?: string; parts?: "all" | "manifest" | "covers"; className?: string }) {
  if (input.students.length === 0) return null;
  const m = examPackModel(input);
  const base = id ?? "exam-pack";
  return (
    <div id={id} lang={m.lang} className={cn("galmee-exam-pack grid gap-8 bg-white p-4 text-black", className)}>
      {parts !== "covers" ? <ExamManifest m={m} titleId={`${base}-manifest`} /> : null}
      {parts !== "manifest" ? m.covers.map((c) => <ExamCoverSheet key={c.id} m={m} cover={c} titleId={`${base}-cover-${c.id}`} />) : null}
    </div>
  );
}
