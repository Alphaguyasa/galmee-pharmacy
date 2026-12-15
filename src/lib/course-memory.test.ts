import { describe, expect, it } from "vitest";
import { courseKey, decodeCourse, encodeCourses, expiredKeys, validCourse } from "./course-memory";

const NOW = Date.parse("2026-12-15T10:00:00Z");
const course = { perDose: 1, timesPerDay: 3, days: 5 };

describe("course memory", () => {
  it("brings back the course of the right item of the sale", () => {
    const raw = encodeCourses({ amox: course, ors: { perDose: 0.5, timesPerDay: 2, days: 3 } }, NOW);
    expect(decodeCourse(raw, "amox", NOW + 60_000)).toEqual(course);
    expect(decodeCourse(raw, "ors", NOW)).toEqual({ perDose: 0.5, timesPerDay: 2, days: 3 });
    expect(decodeCourse(raw, "other", NOW)).toBeNull();
  });

  it("forgets after a day, and ignores a clock far behind", () => {
    const raw = encodeCourses({ amox: course }, NOW);
    expect(decodeCourse(raw, "amox", NOW + 25 * 3_600_000)).toBeNull();
    expect(decodeCourse(raw, "amox", NOW - 2 * 3_600_000)).toBeNull();
  });

  it("keeps only courses a sticker can hold, and nothing when none are left", () => {
    expect(validCourse({ perDose: 1.5, timesPerDay: 3, days: 7 })).toBe(true);
    expect(validCourse({ perDose: 0.3, timesPerDay: 3, days: 7 })).toBe(false);
    expect(validCourse({ perDose: 25, timesPerDay: 3, days: 7 })).toBe(false);
    expect(validCourse({ perDose: 1, timesPerDay: 7, days: 7 })).toBe(false);
    expect(validCourse({ perDose: 1, timesPerDay: 3, days: 120 })).toBe(false);
    expect(encodeCourses({ x: { perDose: 1, timesPerDay: 3, days: 0 } }, NOW)).toBeNull();
  });

  it("reads broken or foreign values as nothing", () => {
    expect(decodeCourse(null, "a", NOW)).toBeNull();
    expect(decodeCourse("{not json", "a", NOW)).toBeNull();
    expect(decodeCourse(JSON.stringify({ at: NOW, items: { a: { perDose: "1" } } }), "a", NOW)).toBeNull();
  });

  it("lists only its own old or broken entries for removal", () => {
    const fresh = encodeCourses({ a: course }, NOW);
    const old = encodeCourses({ a: course }, NOW - 2 * 86_400_000);
    const keys = expiredKeys(
      [[courseKey("s1"), fresh], [courseKey("s2"), old], [courseKey("s3"), "junk"], ["galmee.offline.queue", "x"]],
      NOW,
    );
    expect(keys).toEqual([courseKey("s2"), courseKey("s3")]);
  });
});
