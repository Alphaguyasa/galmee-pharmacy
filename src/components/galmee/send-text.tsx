import { MessageSquare } from "lucide-react";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { phoneMessageStrings, smsHref, smsNumber } from "@/lib/galmee/phone-messages";

/** A receipt or a note sent by the business's own phone: as an SMS to the person, or through any app that shares text. */
export function SendText({ phone, text, lang }: { phone: string | null; text: string; lang: string }) {
  const s = phoneMessageStrings(lang);
  const number = smsNumber(phone);
  return (
    <div className="flex flex-wrap items-center gap-x-5 print:hidden">
      {number ? (
        <a href={smsHref(number, text)} className="inline-flex min-h-12 items-center gap-1.5 text-sm underline underline-offset-4">
          <MessageSquare className="size-4" aria-hidden />
          {s.send}
        </a>
      ) : null}
      <ShareTextButton lang={lang} label={s.share} text={text} />
    </div>
  );
}
