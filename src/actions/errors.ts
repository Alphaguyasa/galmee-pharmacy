"use server";

import { clientErrorSchema, createRateLimiter, routeFromPath } from "@/lib/client-error";
import { getUserId } from "@/server/dal/session";
import { sendErrorReport } from "@/server/error-sink";

const allow = createRateLimiter();

/**
 * A screen crashed in the browser. Only signed-in users can report (so the endpoint cannot be
 * used to flood the inbox from outside), at most 20 reports per user per 10 minutes.
 * The path is reduced to its route pattern before it leaves the server.
 */
export async function reportClientError(input: unknown): Promise<void> {
  if (!process.env.SENTRY_DSN) return;
  const parsed = clientErrorSchema.safeParse(input);
  if (!parsed.success) return;
  const userId = await getUserId();
  if (!userId || !allow(userId, Date.now())) return;

  const { name, message, stack, path } = parsed.data;
  const err = Object.assign(new Error(message), { name: name || "Error", stack: stack ? `${name}: ${message}\n${stack}` : undefined });
  const route = routeFromPath(path);
  await sendErrorReport(err, { routePath: route, routeType: "client-render", path: route, method: "GET" }, "javascript");
}
