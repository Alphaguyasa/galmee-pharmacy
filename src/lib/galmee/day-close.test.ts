import { describe, expect, it } from "vitest";
import {
  DAY_CLOSE_STRINGS,
  LATE_CLOSE_DAYS,
  addisClock,
  closableDays,
  closeErrorCode,
  closedDayGrid,
  gridStart,
  toClosures,
  type DayClosure,
} from "./day-close";

// 2026-12-09 is a Wednesday.
const TODAY = "2026-12-09";
const c = (day: string, closedAt = `${day}T17:10:00Z`): DayClosure => ({ day, closedAt });

describe("gridStart", () => {
  it("starts on the Monday of the first of the shown weeks", () => {
    expect(gridStart(TODAY, 1)).toBe("2026-12-07");
    expect(gridStart(TODAY, 4)).toBe("2026-11-16");
    expect(gridStart("2026-12-07", 1)).toBe("2026-12-07");
    expect(gridStart("2026-12-13", 1)).toBe("2026-12-07");
  });
});

describe("closedDayGrid", () => {
  it("marks closed days, grey past days, today and the days after today", () => {
    const g = closedDayGrid({ today: TODAY, closures: [c("2026-12-07")], weeks: 1 });
    expect(g.weeks).toHaveLength(1);
    expect(g.weeks[0].map((x) => x.state)).toEqual(["closed", "notClosed", "today", "none", "none", "none", "none"]);
    expect(g.weeks[0][0].closedAt).toBe("2026-12-07T17:10:00Z");
    expect(g.counted).toBe(2);
    expect(g.closed).toBe(1);
  });

  it("a missed day is grey (notClosed), never anything louder", () => {
    const g = closedDayGrid({ today: TODAY, closures: [], weeks: 4 });
    const states = new Set(g.weeks.flat().map((x) => x.state));
    expect([...states].sort()).toEqual(["none", "notClosed", "today"]);
  });

  it("counts today once it is closed", () => {
    const g = closedDayGrid({ today: TODAY, closures: [c(TODAY), c("2026-12-08")], weeks: 1 });
    expect(g.weeks[0][2].state).toBe("closed");
    expect(g.counted).toBe(3);
    expect(g.closed).toBe(2);
  });

  it("leaves the days before the business started empty, not grey", () => {
    const g = closedDayGrid({ today: TODAY, closures: [], weeks: 1, since: "2026-12-08" });
    expect(g.weeks[0].map((x) => x.state)).toEqual(["none", "notClosed", "today", "none", "none", "none", "none"]);
    expect(g.counted).toBe(1);
  });

  it("keeps the first close when a day appears twice", () => {
    const g = closedDayGrid({
      today: TODAY,
      closures: [c("2026-12-08", "2026-12-08T18:00:00Z"), c("2026-12-08", "2026-12-08T16:00:00Z")],
      weeks: 1,
    });
    expect(g.weeks[0][1].closedAt).toBe("2026-12-08T16:00:00Z");
    expect(g.closed).toBe(1);
  });

  it("gives 4 full Monday-first weeks with Ethiopian day numbers", () => {
    const g = closedDayGrid({ today: TODAY, closures: [] });
    expect(g.weeks).toHaveLength(4);
    expect(g.weeks.every((w) => w.length === 7)).toBe(true);
    expect(g.weeks[0][0].day).toBe("2026-11-16");
    expect(g.weeks[3][2].day).toBe(TODAY);
    // 2026-12-09 = Hidar 30, 2019 E.C.
    expect(g.weeks[3][2].ethDay).toBe(30);
  });
});

describe("closableDays", () => {
  it("offers today and the two days before, newest first, minus closed ones", () => {
    expect(LATE_CLOSE_DAYS).toBe(2);
    expect(closableDays(TODAY, [])).toEqual([TODAY, "2026-12-08", "2026-12-07"]);
    expect(closableDays(TODAY, [c(TODAY), c("2026-12-07")])).toEqual(["2026-12-08"]);
  });

  it("never offers a day before the business started", () => {
    expect(closableDays(TODAY, [], TODAY)).toEqual([TODAY]);
  });
});

describe("toClosures", () => {
  it("keeps well-formed rows only", () => {
    expect(
      toClosures([
        { business_date: "2026-12-08", closed_at: "2026-12-08T17:00:00+00:00" },
        { business_date: "8/12/2026", closed_at: "2026-12-08T17:00:00Z" },
        { business_date: "2026-12-07", closed_at: "not a time" },
        null,
      ]),
    ).toEqual([{ day: "2026-12-08", closedAt: "2026-12-08T17:00:00+00:00" }]);
    expect(toClosures(null)).toEqual([]);
  });
});

describe("addisClock and errors", () => {
  it("shows the close time in Addis Ababa", () => {
    expect(addisClock("2026-12-09T17:14:00Z")).toBe("20:14");
    expect(addisClock("2026-12-09T22:05:00Z")).toBe("01:05");
  });

  it("maps the database's out-of-range error", () => {
    expect(closeErrorCode("day_out_of_range")).toBe("too_late");
    expect(closeErrorCode("permission denied")).toBe("generic");
    expect(closeErrorCode(undefined)).toBe("generic");
  });
});

describe("strings", () => {
  it("exist in all three languages with seven weekdays and no red-flag wording", () => {
    for (const lang of ["en", "am", "om"] as const) {
      const s = DAY_CLOSE_STRINGS[lang];
      expect(s.weekdays).toHaveLength(7);
      expect(s.summary(3, 5)).toContain("3");
      expect(s.closeDay("X")).toContain("X");
    }
    const en = Object.values(DAY_CLOSE_STRINGS.en).filter((v) => typeof v === "string").join(" ");
    expect(en).not.toMatch(/streak|missed|failed|lost/i);
  });
});
