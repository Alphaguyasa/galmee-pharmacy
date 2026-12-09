import { describe, expect, it } from "vitest";
import {
  FAST_NAMES,
  RAMADAN_START,
  SUHUR_QUIET,
  clock,
  fastsBetween,
  fastsForEthYear,
  fastsForYear,
  fastsOn,
  isWedFriFast,
  ramadanDay,
  ramadanTimetable,
  sunsetMinutes,
} from "./fasting";
import { MUSLIM_HOLIDAYS, holidayDay, holidaysBetween } from "./holidays";
import { ethToIso, isoToJdn, weekdayIndex } from "./eth-calendar";

const days = (from: string, to: string) => isoToJdn(to) - isoToJdn(from) + 1;

describe("fastsForEthYear", () => {
  it("resolves the Abiy Tsom window for 2019-2021 EC", () => {
    const abiy = (y: number) => fastsForEthYear(y).find((w) => w.code === "abiy_tsom");
    expect(abiy(2019)).toMatchObject({ fromDay: "2027-03-08", toDay: "2027-05-01", expected: false });
    expect(abiy(2020)).toMatchObject({ fromDay: "2028-02-21", toDay: "2028-04-15" });
    expect(abiy(2021)).toMatchObject({ fromDay: "2029-02-12", toDay: "2029-04-07" });
  });
  it("Abiy Tsom is 55 days, Monday to the Saturday before Fasika", () => {
    for (let y = 2025; y <= 2040; y++) {
      const w = fastsForYear(y).find((f) => f.code === "abiy_tsom")!;
      expect(days(w.fromDay, w.toDay)).toBe(55);
      expect(weekdayIndex(w.fromDay)).toBe(0);
      expect(weekdayIndex(w.toDay)).toBe(5);
    }
  });
  it("Filseta is Nehase 1-15", () => {
    const w = fastsForEthYear(2019).find((f) => f.code === "filseta")!;
    expect(w.fromDay).toBe(ethToIso({ year: 2019, month: 12, day: 1 }));
    expect(w.toDay).toBe(ethToIso({ year: 2019, month: 12, day: 15 }));
    expect(w).toMatchObject({ fromDay: "2027-08-07", toDay: "2027-08-21" });
  });
  it("resolves the Eid days of 2019-2021 EC", () => {
    const eids = (y: number) =>
      holidaysBetween(ethToIso({ year: y, month: 1, day: 1 }), ethToIso({ year: y, month: 13, day: 5 }))
        .filter((h) => h.code === "eid_al_fitr" || h.code === "eid_al_adha")
        .map((h) => `${h.code} ${h.day}`);
    expect(eids(2019)).toEqual(["eid_al_fitr 2027-03-10", "eid_al_adha 2027-05-16"]);
    expect(eids(2020)).toEqual(["eid_al_fitr 2028-02-27", "eid_al_adha 2028-05-05"]);
    expect(eids(2021)).toEqual(["eid_al_fitr 2029-02-14", "eid_al_adha 2029-04-24"]);
  });
  it("Ramadan ends the day before Eid al-Fitr and lasts 29 or 30 days", () => {
    for (const year of Object.keys(RAMADAN_START).map(Number)) {
      const w = fastsForYear(year).find((f) => f.code === "ramadan")!;
      expect(w.fromDay).toBe(RAMADAN_START[year]);
      expect(isoToJdn(w.toDay) + 1).toBe(isoToJdn(MUSLIM_HOLIDAYS[year].eid_al_fitr!));
      expect([29, 30]).toContain(days(w.fromDay, w.toDay));
    }
  });
  it("lists no Ramadan for a year outside the table instead of guessing", () => {
    expect(fastsForYear(2031).map((f) => f.code)).toEqual(["abiy_tsom", "filseta"]);
    expect(ramadanTimetable(2031)).toEqual([]);
  });
});

describe("fastsOn / fastsBetween", () => {
  it("finds overlapping Ramadan and Abiy Tsom in March 2027", () => {
    expect(fastsOn("2027-03-08").map((f) => f.code).sort()).toEqual(["abiy_tsom", "ramadan"]);
    expect(fastsOn("2027-03-10").map((f) => f.code)).toEqual(["abiy_tsom"]);
    expect(fastsOn("2027-06-01")).toEqual([]);
  });
  it("Ramadan stays expected until its last day has passed", () => {
    expect(fastsOn("2026-03-01", "2026-03-01").find((f) => f.code === "ramadan")!.expected).toBe(true);
    expect(fastsOn("2026-03-01", "2026-03-20").find((f) => f.code === "ramadan")!.expected).toBe(false);
  });
  it("catches a window that started before the range", () => {
    expect(fastsBetween("2027-04-20", "2027-04-25").map((f) => f.code)).toEqual(["abiy_tsom"]);
    expect(fastsBetween("2027-04-25", "2027-04-20")).toEqual([]);
  });
});

describe("isWedFriFast", () => {
  it("Wednesdays and Fridays fast, other days do not", () => {
    expect(isWedFriFast("2026-12-09")).toBe(true); // Wednesday
    expect(isWedFriFast("2026-12-11")).toBe(true); // Friday
    expect(isWedFriFast("2026-12-10")).toBe(false);
  });
  it("no fast from Fasika through Pentecost", () => {
    expect(isWedFriFast("2026-04-15")).toBe(false); // Wednesday after Fasika 2026-04-12
    expect(isWedFriFast("2026-05-29")).toBe(false); // Friday, Pentecost week (Pentecost 2026-05-31)
    expect(isWedFriFast("2026-06-03")).toBe(true);
  });
  it("no fast when Genna or Timket falls on the day", () => {
    expect(isWedFriFast("2026-01-07")).toBe(false); // Genna 2026 is a Wednesday
    const timketOnFast: string[] = [];
    for (let y = 2025; y <= 2040; y++) {
      const t = holidayDay("timket", y)!;
      if (weekdayIndex(t) === 2 || weekdayIndex(t) === 4) timketOnFast.push(t);
    }
    expect(timketOnFast.length).toBeGreaterThan(0);
    for (const t of timketOnFast) expect(isWedFriFast(t)).toBe(false);
  });
});

describe("sunset and iftar", () => {
  it("Addis Ababa sunset stays between 18:00 and 18:50 all year", () => {
    for (let j = isoToJdn("2027-01-01"); j < isoToJdn("2028-01-01"); j += 7) {
      const m = sunsetMinutes(new Date((j - 2440588) * 864e5).toISOString().slice(0, 10));
      expect(m).toBeGreaterThanOrEqual(18 * 60);
      expect(m).toBeLessThanOrEqual(18 * 60 + 50);
    }
  });
  it("is latest in June and earliest in November", () => {
    expect(clock(sunsetMinutes("2026-06-21"))).toBe("18:46");
    expect(clock(sunsetMinutes("2026-11-05"))).toBe("18:02");
    expect(clock(sunsetMinutes("2026-03-20"))).toBe("18:36");
  });
  it("gives each Ramadan day iftar, summary time and the quiet hour", () => {
    const d = ramadanDay("2026-03-01", "2026-03-01")!;
    expect(d.iftar).toBe(clock(sunsetMinutes("2026-03-01")));
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    expect(toMin(d.summaryFrom) - toMin(d.iftar)).toBe(45);
    expect(toMin(d.iftar) - toMin(d.quietFrom)).toBe(60);
    expect(d.expected).toBe(true);
    expect(ramadanDay("2026-03-20")).toBeNull(); // Eid, not Ramadan
  });
  it("a 2026 Ramadan timetable has one row per fasting day", () => {
    const t = ramadanTimetable(2026);
    expect(t.length).toBe(30);
    expect(t[0].day).toBe("2026-02-18");
    expect(t[29].day).toBe("2026-03-19");
  });
  it("the suhur quiet window is fixed", () => {
    expect(SUHUR_QUIET).toEqual({ from: "03:30", to: "05:30" });
    expect(clock(-30)).toBe("23:30");
  });
});

it("names every fast in am, om and en", () => {
  for (const names of Object.values(FAST_NAMES)) for (const v of Object.values(names)) expect(v.length).toBeGreaterThan(2);
});
