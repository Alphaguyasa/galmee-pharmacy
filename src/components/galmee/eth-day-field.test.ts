import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { dayFieldStrings, dayOutOfRange, startDay, yearAnchor } from "@/lib/galmee/eth-day-field";
import { EthDayField } from "./eth-day-field";

const TODAY = "2026-12-21"; // Tahsas 12, 2019

describe("eth-day-field logic", () => {
  it("starts on the given day, else min/max/today when required, else empty", () => {
    expect(startDay({ value: "2027-01-05", required: true, today: TODAY })).toBe("2027-01-05");
    expect(startDay({ value: "", required: true, today: TODAY })).toBe(TODAY);
    expect(startDay({ required: true, min: "2027-01-01", today: TODAY })).toBe("2027-01-01");
    expect(startDay({ required: true, max: "2026-12-01", today: TODAY })).toBe("2026-12-01");
    expect(startDay({ value: "bad", required: false, today: TODAY })).toBe("");
  });
  it("flags days outside min/max", () => {
    expect(dayOutOfRange("2026-12-20", TODAY)).toBe("early");
    expect(dayOutOfRange("2026-12-22", undefined, TODAY)).toBe("late");
    expect(dayOutOfRange(TODAY, TODAY, TODAY)).toBeNull();
  });
  it("offers next year unless max is set", () => {
    expect(yearAnchor(TODAY)).toBe("2027-12-22");
    expect(yearAnchor(TODAY, TODAY)).toBe(TODAY);
  });
  it("has strings in every language, English as fallback", () => {
    for (const l of ["am", "om", "en"]) expect(dayFieldStrings(l).from("X")).toContain("X");
    expect(dayFieldStrings("fr").pick).toBe("Pick a day");
  });
});

describe("EthDayField", () => {
  it("renders the Ethiopian selects, the hidden Gregorian value and the full date", () => {
    const html = renderToStaticMarkup(createElement(EthDayField, { name: "day", label: "Day", lang: "en", defaultValue: TODAY, today: TODAY }));
    expect(html).toContain('type="hidden" name="day" value="2026-12-21"');
    expect(html).toContain("Tahsas 12, 2019");
    expect(html).toContain("<legend");
  });
  it("an optional empty field shows only the pick button and sends nothing", () => {
    const html = renderToStaticMarkup(createElement(EthDayField, { name: "d", label: "Day", lang: "om", required: false, today: TODAY }));
    expect(html).toContain('name="d" value=""');
    expect(html).toContain("Guyyaa filadhu");
    expect(html).not.toContain("<select");
  });
  it("warns about a day after max", () => {
    const html = renderToStaticMarkup(createElement(EthDayField, { name: "d", label: "Day", lang: "en", defaultValue: "2026-12-25", max: TODAY, today: TODAY }));
    expect(html).toContain("Pick Tahsas 12, 2019 E.C. or earlier.");
  });
});
