import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { type TrustChecklist, TRUST_STRINGS, trustLang, trustSections } from "@/lib/galmee/trust";
import { cn } from "@/lib/utils";

/** Trust page body: one card per question, only sentences whose feature is live in this app. */
export function TrustScreen({ lang, checklist, contact }: { lang: string; checklist: TrustChecklist; contact: string }) {
  const s = TRUST_STRINGS[trustLang(lang)];
  const sections = trustSections(lang, checklist);
  return (
    <article className="grid gap-4">
      <header className="grid gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <ShieldCheck aria-hidden className="size-7 shrink-0 text-primary" />
          {s.title}
        </h1>
        <p className="text-muted-foreground">{s.intro}</p>
      </header>
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`trust-${section.id}`} className="grid gap-1.5 rounded-md border p-4">
          <h2 id={`trust-${section.id}`} className="text-lg font-semibold">
            {section.question}
          </h2>
          {section.answer.map((line, i) => (
            <p key={i} className="break-words">
              {line}
            </p>
          ))}
          {section.id === "report" && (
            <p className="break-all pt-1">
              {s.contactBody}:{" "}
              <a className="font-semibold text-primary underline underline-offset-4" href={`mailto:${contact}`}>
                {contact}
              </a>
            </p>
          )}
        </section>
      ))}
    </article>
  );
}

/** Small footer link to the trust page, for login screens and other public pages. Apps with a locale prefix pass `href`. */
export function TrustLink({ lang, className, href = "/trust" }: { lang: string; className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("text-sm text-muted-foreground underline underline-offset-4", className)}>
      {TRUST_STRINGS[trustLang(lang)].link}
    </Link>
  );
}
