import { normalizeCode } from "@/lib/galmee/staff";
import { JoinPage } from "../join-page";

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // A broken %-escape in a typed or cut link must not crash the page: fall back to the raw text.
  let raw = code;
  try {
    raw = decodeURIComponent(code);
  } catch {}
  // Only the code's own characters reach the form; anything else in the link is dropped.
  return <JoinPage code={normalizeCode(raw).replace(/[^A-Z0-9]/g, "").slice(0, 6)} />;
}
