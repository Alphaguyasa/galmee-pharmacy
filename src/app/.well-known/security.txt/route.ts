import { securityTxt } from "@/lib/galmee/trust";
import { SECURITY_CONTACT } from "@/lib/trust-claims";

/** RFC 9116 security.txt; built per request so Expires never runs out. */
export function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const body = securityTxt({
    contact: SECURITY_CONTACT,
    canonical: `${origin}/.well-known/security.txt`,
    policy: `${origin}/trust`,
    now: new Date(),
  });
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" },
  });
}
