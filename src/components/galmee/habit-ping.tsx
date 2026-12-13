"use client";

import { useEffect } from "react";
import { markHabit } from "@/actions/habit";
import { addisDay } from "@/lib/galmee/eth-calendar";
import {
  cameFromSummary,
  needsAppOpen,
  rememberAppOpen,
  rememberFromSummary,
  takeFromSummary,
  withoutSummaryParam,
  type KeyValueStore,
} from "@/lib/galmee/habit";

function storage(kind: "local" | "session"): KeyValueStore | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Galmee kit: mounted once in the signed-in layout. Sends the first app open of the day, and a summary tap when the
 * page was opened from a Telegram summary link (`?src=summary`, removed from the address afterwards). Renders nothing.
 */
export function HabitPing({ userId }: { userId: string }) {
  useEffect(() => {
    const day = addisDay();
    const local = storage("local");
    if (needsAppOpen(local, userId, day)) {
      markHabit("app_open")
        .then((r) => {
          if (r !== "failed") rememberAppOpen(local, userId, day);
        })
        .catch(() => {});
    }
    if (cameFromSummary(window.location.search)) {
      rememberFromSummary(storage("session"));
      markHabit("summary_read").catch(() => {});
      const { pathname, search, hash } = window.location;
      window.history.replaceState(window.history.state, "", withoutSummaryParam(pathname, search, hash));
    }
  }, [userId]);
  return null;
}

/** Call after a successful action: counts it as done from a summary when this tab arrived from one (first time only). */
export function noteActionFromSummary(): void {
  if (takeFromSummary(storage("session"))) markHabit("action_from_summary").catch(() => {});
}
