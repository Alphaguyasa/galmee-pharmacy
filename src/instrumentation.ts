import type { Instrumentation } from "next";
import { sendErrorReport } from "@/server/error-sink";

/**
 * Server errors go to Sentry when SENTRY_DSN is set (server-only variable); without it nothing is sent.
 * Errors from screens rendering in the browser are sent by src/actions/errors.ts.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  await sendErrorReport(err, {
    routePath: context.routePath,
    routeType: context.routeType,
    path: request.path,
    method: request.method,
  });
};
