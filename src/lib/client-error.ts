import { z } from "zod";

/**
 * Errors thrown while a screen renders in the browser. Server errors are already reported by
 * src/instrumentation.ts, so errors that carry a Next.js digest (they came from the server) are
 * skipped here to avoid counting them twice.
 */

export const clientErrorSchema = z.object({
  name: z.string().trim().max(100).default("Error"),
  message: z.string().max(2000).default(""),
  stack: z.string().max(8000).optional(),
  path: z.string().max(500).regex(/^\//),
});

export type ClientErrorReport = z.infer<typeof clientErrorSchema>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Route pattern from a browser path: no query or hash, record ids and numbers replaced,
 * so reports group by screen and no sale, customer or phone number leaves the device.
 */
export function routeFromPath(path: string): string {
  const clean = path.split("?")[0].split("#")[0];
  const parts = clean
    .split("/")
    .filter(Boolean)
    .map((seg) => (UUID.test(seg) ? "[id]" : /\d/.test(seg) ? "[n]" : seg.slice(0, 60)));
  return `/${parts.join("/")}`;
}

/** Only browser-side errors are sent; server errors (with a digest) were reported on the server. */
export function isClientSideError(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  const digest = (error as { digest?: unknown }).digest;
  return digest === undefined || digest === null || digest === "";
}

/**
 * At most `limit` reports per page load, and each distinct error once, so a render loop
 * or a flaky screen cannot flood the inbox or use the phone's data.
 */
export function createReportGate(limit = 5) {
  const seen = new Set<string>();
  return (key: string): boolean => {
    if (seen.size >= limit || seen.has(key)) return false;
    seen.add(key);
    return true;
  };
}

/**
 * Per-user limit on the server: `max` reports per `windowMs`. Kept in memory per server
 * instance, which is enough to stop one signed-in phone from flooding the error inbox.
 */
export function createRateLimiter(max = 20, windowMs = 10 * 60 * 1000) {
  const hits = new Map<string, number[]>();
  return (key: string, now: number): boolean => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 1000) hits.delete(hits.keys().next().value as string);
    return true;
  };
}
