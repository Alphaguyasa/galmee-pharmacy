import { describe, expect, it } from "vitest";
import { refillsDue, steadyRepeats, type Purchase } from "./refills";

const buys = (customerId: string, itemId: string, days: string[]): Purchase[] => days.map((day) => ({ customerId, itemId, day }));

describe("refillsDue", () => {
  const today = "2026-12-15";

  it("finds a monthly buyer due this week, with the typical gap and the due day", () => {
    const r = refillsDue(buys("almaz", "amlo", ["2026-08-18", "2026-09-17", "2026-10-17", "2026-11-17"]), today);
    expect(r).toEqual([{ customerId: "almaz", itemId: "amlo", times: 4, everyDays: 30, lastDay: "2026-11-17", dueDay: "2026-12-17", inDays: 2 }]);
  });

  it("lists overdue ones first, and drops those long overdue or not yet near", () => {
    const r = refillsDue([
      ...buys("late", "met", ["2026-09-01", "2026-10-01", "2026-10-31", "2026-11-10"].slice(0, 3)), // due 11-30: 15 days late -> gone
      ...buys("over", "met", ["2026-09-06", "2026-10-06", "2026-11-05"]), // due 12-05: 10 days late
      ...buys("soon", "met", ["2026-09-20", "2026-10-20", "2026-11-19"]), // due 12-19
      ...buys("far", "met", ["2026-10-01", "2026-11-01", "2026-12-01"]), // due 12-31
    ], today);
    expect(r.map((x) => [x.customerId, x.inDays])).toEqual([["over", -10], ["soon", 4]]);
  });

  it("needs three purchases on different days at a steady pace", () => {
    expect(refillsDue(buys("a", "x", ["2026-10-16", "2026-11-15"]), today)).toEqual([]);
    expect(refillsDue(buys("a", "x", ["2026-10-16", "2026-11-15", "2026-11-15"]), today)).toEqual([]);
    // 10 days then 50 days: not a habit
    expect(refillsDue(buys("a", "x", ["2026-10-06", "2026-10-16", "2026-12-05"]), today)).toEqual([]);
  });

  it("ignores weekly buyers and twice-a-year ones", () => {
    expect(refillsDue(buys("a", "x", ["2026-11-24", "2026-12-01", "2026-12-08"]), today)).toEqual([]);
    expect(refillsDue(buys("a", "x", ["2026-01-01", "2026-06-01", "2026-11-01"]), today)).toEqual([]);
  });

  it("follows the recent habit when an old gap was different", () => {
    const r = refillsDue(buys("b", "ins", ["2026-03-01", "2026-06-15", "2026-09-15", "2026-10-15", "2026-11-14"]), today);
    expect(r.map((x) => [x.everyDays, x.dueDay])).toEqual([[30, "2026-12-14"]]);
  });
});

describe("steadyRepeats", () => {
  it("keeps patterns that are not due yet (customer page), soonest first", () => {
    const r = steadyRepeats([
      ...buys("a", "far", ["2026-10-01", "2026-11-01", "2026-12-01"]),
      ...buys("a", "soon", ["2026-09-20", "2026-10-20", "2026-11-19"]),
    ], "2026-12-15");
    expect(r.map((x) => [x.itemId, x.inDays])).toEqual([["soon", 4], ["far", 17]]);
    expect(refillsDue(buys("a", "far", ["2026-10-01", "2026-11-01", "2026-12-01"]), "2026-12-15")).toEqual([]);
  });
});
