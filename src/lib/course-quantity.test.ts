import { describe, expect, it } from "vitest";
import { courseKind, courseQuantity, parseCounterNumber } from "./course-quantity";

describe("courseKind", () => {
  it.each([
    ["tablet", "single"],
    ["sachet", "single"],
    ["piece", "single"],
    ["strip", "pack"],
    ["pack", "pack"],
    ["bottle", null],
    ["tube", null],
    ["inhaler", null],
    ["", null],
  ] as const)("%s is %s", (unit, kind) => expect(courseKind(unit)).toBe(kind));
});

describe("courseQuantity", () => {
  it("multiplies dose, times a day and days for single tablets", () => {
    expect(courseQuantity({ perDose: 1, timesPerDay: 3, days: 7, packSize: 1 })).toEqual({ ok: true, doses: 21, sellQty: 21, spare: 0 });
  });

  it("rounds up to whole strips and shows the spare tablets", () => {
    // 2 x 3 x 5 = 30 tablets; strips of 10 -> 3 strips exactly.
    expect(courseQuantity({ perDose: 2, timesPerDay: 3, days: 5, packSize: 10 })).toEqual({ ok: true, doses: 30, sellQty: 3, spare: 0 });
    // 1 x 3 x 7 = 21 tablets; strips of 10 -> 3 strips, 9 spare.
    expect(courseQuantity({ perDose: 1, timesPerDay: 3, days: 7, packSize: 10 })).toEqual({ ok: true, doses: 21, sellQty: 3, spare: 9 });
  });

  it("rounds half tablets up to a whole tablet", () => {
    // 0.5 x 3 x 5 = 7.5 -> 8 tablets.
    expect(courseQuantity({ perDose: 0.5, timesPerDay: 3, days: 5, packSize: 1 })).toEqual({ ok: true, doses: 8, sellQty: 8, spare: 0 });
    expect(courseQuantity({ perDose: 0.5, timesPerDay: 2, days: 5, packSize: 1 })).toEqual({ ok: true, doses: 5, sellQty: 5, spare: 0 });
  });

  it("does not round up float noise", () => {
    // 0.1 x 3 x 10 is 3.0000000000000004 in floating point.
    expect(courseQuantity({ perDose: 0.1, timesPerDay: 3, days: 10, packSize: 1 })).toMatchObject({ doses: 3 });
  });

  it.each([
    [{ perDose: 0, timesPerDay: 3, days: 5, packSize: 1 }, "perDose"],
    [{ perDose: 21, timesPerDay: 3, days: 5, packSize: 1 }, "perDose"],
    [{ perDose: Number.NaN, timesPerDay: 3, days: 5, packSize: 1 }, "perDose"],
    [{ perDose: 1, timesPerDay: 0, days: 5, packSize: 1 }, "times"],
    [{ perDose: 1, timesPerDay: 7, days: 5, packSize: 1 }, "times"],
    [{ perDose: 1, timesPerDay: 1.5, days: 5, packSize: 1 }, "times"],
    [{ perDose: 1, timesPerDay: 3, days: 0, packSize: 1 }, "days"],
    [{ perDose: 1, timesPerDay: 3, days: 91, packSize: 1 }, "days"],
    [{ perDose: 1, timesPerDay: 3, days: 5, packSize: 0 }, "packSize"],
    [{ perDose: 1, timesPerDay: 3, days: 5, packSize: 2.5 }, "packSize"],
    [{ perDose: 1, timesPerDay: 3, days: 5, packSize: 1001 }, "packSize"],
  ])("refuses %o on %s", (input, field) => expect(courseQuantity(input)).toEqual({ ok: false, field }));
});

describe("parseCounterNumber", () => {
  it.each([
    ["1", 1],
    [" 2 ", 2],
    ["1.5", 1.5],
    ["1,5", 1.5],
    ["½", 0.5],
    ["1½", 1.5],
    [".5", 0.5],
  ])("%s is %s", (raw, n) => expect(parseCounterNumber(raw)).toBe(n));

  it.each(["", "abc", "1.2.3", "-1", "1e3"])("%s is not a number", (raw) => expect(parseCounterNumber(raw)).toBeNaN());
});
