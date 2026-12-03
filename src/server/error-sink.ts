import { authHeader, buildErrorEnvelope, parseDsn, type ErrorContext } from "@/lib/error-report";

/**
 * Sends one error to Sentry when SENTRY_DSN (server-only) is set. Never throws and gives up
 * after 3 seconds, so reporting cannot slow down or break a page or an action.
 */
export async function sendErrorReport(
  err: unknown,
  ctx: ErrorContext,
  platform: "node" | "javascript" = "node",
): Promise<void> {
  const dsn = parseDsn(process.env.SENTRY_DSN);
  if (!dsn) return;
  try {
    const body = buildErrorEnvelope(err, ctx, {
      dsn,
      eventId: crypto.randomUUID().replace(/-/g, ""),
      now: new Date(),
      release: process.env.VERCEL_GIT_COMMIT_SHA,
      environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
      platform,
    });
    await fetch(dsn.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": authHeader(dsn) },
      body,
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Monitoring must never take the app down with it.
  }
}
