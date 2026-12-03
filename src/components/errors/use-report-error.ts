"use client";

import { useEffect } from "react";
import { reportClientError } from "@/actions/errors";
import { createReportGate, isClientSideError } from "@/lib/client-error";

const gate = createReportGate(5);

/** Reports a screen that crashed in the browser, once per distinct error, at most 5 per page load. */
export function useReportError(error: unknown) {
  useEffect(() => {
    if (!isClientSideError(error)) return;
    const path = window.location.pathname;
    if (!gate(`${path}|${error.name}|${error.message}`)) return;
    reportClientError({
      name: error.name,
      message: error.message,
      stack: error.stack?.split("\n").slice(1).join("\n").slice(0, 8000),
      path,
    }).catch(() => {
      // Offline or the server is down: nothing more to do.
    });
  }, [error]);
}
