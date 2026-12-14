"use client";

import { useState } from "react";
import { ReauthSheet } from "./reauth-sheet";

/**
 * A link (e.g. a full-data download) that asks for the password again first when it was last
 * typed outside the re-auth window. `check` and `confirm` are the app's server actions; the
 * route behind `href` checks again on the server.
 */
export function ReauthLink({
  href,
  lang,
  className,
  children,
  check,
  confirm,
}: {
  href: string;
  lang: string;
  className?: string;
  children: React.ReactNode;
  check: () => Promise<boolean>;
  confirm: (password: string) => Promise<"ok" | "wrong" | "generic">;
}) {
  const [asking, setAsking] = useState(false);

  async function onClick(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    let recent = false;
    try {
      recent = await check();
    } catch {
      recent = false;
    }
    if (recent) window.location.assign(href);
    else setAsking(true);
  }

  return (
    <>
      <a href={href} onClick={onClick} className={className}>
        {children}
      </a>
      <ReauthSheet
        open={asking}
        lang={lang}
        confirm={confirm}
        onClose={() => setAsking(false)}
        onConfirmed={() => {
          setAsking(false);
          window.location.assign(href);
        }}
      />
    </>
  );
}
