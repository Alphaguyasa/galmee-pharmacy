import { describe, expect, it } from "vitest";
import {
  cameFromSummary,
  isHabitKind,
  isMissingHabitFunction,
  needsAppOpen,
  rememberAppOpen,
  rememberFromSummary,
  takeFromSummary,
  withoutSummaryParam,
  type KeyValueStore,
} from "./habit";

function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

describe("habit kit", () => {
  it("accepts only the three kinds", () => {
    expect(isHabitKind("app_open")).toBe(true);
    expect(isHabitKind("summary_read")).toBe(true);
    expect(isHabitKind("action_from_summary")).toBe(true);
    expect(isHabitKind("sale")).toBe(false);
    expect(isHabitKind(undefined)).toBe(false);
  });

  it("sends app_open once per person per Addis day on a device", () => {
    const s = memoryStore();
    expect(needsAppOpen(s, "u1", "2026-12-13")).toBe(true);
    rememberAppOpen(s, "u1", "2026-12-13");
    expect(needsAppOpen(s, "u1", "2026-12-13")).toBe(false);
    expect(needsAppOpen(s, "u2", "2026-12-13")).toBe(true);
    expect(needsAppOpen(s, "u1", "2026-12-14")).toBe(true);
  });

  it("still sends when storage is missing or throws", () => {
    expect(needsAppOpen(null, "u1", "2026-12-13")).toBe(true);
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {},
    };
    expect(needsAppOpen(broken, "u1", "2026-12-13")).toBe(true);
    expect(() => rememberAppOpen(broken, "u1", "2026-12-13")).not.toThrow();
    expect(takeFromSummary(broken)).toBe(false);
  });

  it("recognises summary links and strips the marker", () => {
    expect(cameFromSummary("?src=summary")).toBe(true);
    expect(cameFromSummary("?src=other")).toBe(false);
    expect(cameFromSummary("")).toBe(false);
    expect(withoutSummaryParam("/stock/buy-list", "?src=summary")).toBe("/stock/buy-list");
    expect(withoutSummaryParam("/stock", "?q=amox&src=summary", "#x")).toBe("/stock?q=amox#x");
  });

  it("attributes only the first action after a summary tap", () => {
    const s = memoryStore();
    expect(takeFromSummary(s)).toBe(false);
    rememberFromSummary(s);
    expect(takeFromSummary(s)).toBe(true);
    expect(takeFromSummary(s)).toBe(false);
  });

  it("knows when the database has no habit_mark yet", () => {
    expect(isMissingHabitFunction("Could not find the function public.habit_mark(p_kind) in the schema cache")).toBe(true);
    expect(isMissingHabitFunction("function public.habit_mark(text) does not exist")).toBe(true);
    expect(isMissingHabitFunction("not_a_member")).toBe(false);
    expect(isMissingHabitFunction(null)).toBe(false);
  });
});
