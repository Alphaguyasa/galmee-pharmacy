import { describe, expect, it } from "vitest";
import {
  MAX_TEXT,
  buildHolidayChecklist,
  checklistNotification,
  holidaysDueForChecklist,
  nextHolidayToPlan,
  summarizeHistory,
} from "./holiday-checklist";
import { samePeriodLastYear } from "./holidays";

const fasika2026 = samePeriodLastYear("fasika", 2026)!; // 2026-04-12, last year 2025-04-20

describe("holidaysDueForChecklist", () => {
  it("picks a holiday exactly 21 days ahead and nothing on the day before", () => {
    expect(holidaysDueForChecklist("2026-03-22").map((h) => h.code)).toEqual(["fasika"]);
    expect(holidaysDueForChecklist("2026-03-21").map((h) => h.code)).not.toContain("fasika");
    expect(holidaysDueForChecklist("2026-03-23").map((h) => h.code)).not.toContain("fasika");
  });
  it("respects a custom lead and refuses silly ones", () => {
    expect(holidaysDueForChecklist("2026-04-05", 7).map((h) => h.code)).toEqual(["fasika"]);
    expect(() => holidaysDueForChecklist("2026-04-05", 0)).toThrow("lead_out_of_range");
    expect(() => holidaysDueForChecklist("2026-04-05", 61)).toThrow("lead_out_of_range");
  });
});

describe("summarizeHistory", () => {
  it("merges names, drops bad rows, sorts by quantity and counts the rest", () => {
    const { items, more } = summarizeHistory(
      [
        { name: "Paracetamol 500mg", qty: 40 },
        { name: "  paracetamol   500MG ", qty: 10 },
        { name: "ORS", qty: 30 },
        { name: "Amoxicillin", qty: 30 },
        { name: "", qty: 99 },
        { name: "Broken", qty: Number.NaN },
        { name: "Returned", qty: -3 },
        { name: "Zero", qty: 0 },
        { name: "Vitamin C", qty: 5 },
      ],
      3,
    );
    expect(items).toEqual([
      { name: "Paracetamol 500mg", qty: 50 },
      { name: "Amoxicillin", qty: 30 },
      { name: "ORS", qty: 30 },
    ]);
    expect(more).toBe(1);
  });
  it("keeps different units apart and cleans control characters", () => {
    const { items } = summarizeHistory([
      { name: "Sugar", qty: 10, unit: "sack" },
      { name: "Sugar", qty: 4, unit: "kg" },
      { name: "Oil\n<b>5L</b>", qty: 2 },
    ]);
    expect(items).toEqual([
      { name: "Sugar", qty: 10, unit: "sack" },
      { name: "Sugar", qty: 4, unit: "kg" },
      { name: "Oil <b>5L</b>", qty: 2 },
    ]);
  });
  it("refuses an out-of-range max", () => {
    expect(() => summarizeHistory([], 0)).toThrow("max_out_of_range");
  });
});

describe("buildHolidayChecklist", () => {
  const rows = [
    { name: "Paracetamol 500mg", qty: 120, unit: "strip" },
    { name: "ORS", qty: 64.5 },
    { name: "Amoxicillin <250>", qty: 1500 },
  ];

  it("shows last year's own figures, biggest first, escaped", () => {
    const c = buildHolidayChecklist({ window: fasika2026, today: "2026-03-22", lang: "en", tenantName: "Abebe & Sons", rows });
    expect(c.hasHistory).toBe(true);
    expect(c.daysAway).toBe(21);
    expect(c.items.map((i) => i.name)).toEqual(["Amoxicillin <250>", "Paracetamol 500mg", "ORS"]);
    expect(c.text).toContain("<b>Easter (Fasika) is in 21 days (");
    expect(c.text).toContain("☐ Amoxicillin &lt;250&gt;: 1,500");
    expect(c.text).toContain("☐ Paracetamol 500mg: 120 strip");
    expect(c.text).toContain("☐ ORS: 64.5");
    expect(c.text).toContain("Check stock and prices");
    expect(c.text).toContain("— Abebe &amp; Sons · Galmee");
    expect(c.text).not.toMatch(/<(?!\/?b>)/);
  });

  it("says plainly when last year has no data, without figures", () => {
    const c = buildHolidayChecklist({ window: fasika2026, today: "2026-03-22", lang: "en", tenantName: "Shop", rows: [] });
    expect(c.hasHistory).toBe(false);
    expect(c.items).toEqual([]);
    expect(c.text).toContain("No sales are recorded around last year's Easter (Fasika)");
    expect(c.text).not.toContain("☐");
  });

  it("writes Amharic with the ገልሜ brand and Afaan Oromo with Galmee", () => {
    const am = buildHolidayChecklist({ window: fasika2026, today: "2026-03-22", lang: "am", tenantName: "ፋርማሲ", rows });
    expect(am.text).toContain("ፋሲካ ከ21 ቀን በኋላ ነው");
    expect(am.text).toContain("በብዛት የተሸጡት");
    expect(am.text).toContain("· ገልሜ");
    expect(am.text).not.toContain("ጋልሜ");
    const om = buildHolidayChecklist({ window: fasika2026, today: "2026-03-22", lang: "om", tenantName: "Farmaasii", rows: [] });
    expect(om.text).toContain("Faasikaa guyyaa 21 booda");
    expect(om.text).toContain("· Galmee");
  });

  it("adds the moon note only for a holiday that still depends on the moon", () => {
    const eid = samePeriodLastYear("eid_al_fitr", 2026)!;
    const c = buildHolidayChecklist({ window: eid, today: "2026-02-27", lang: "en", tenantName: "Shop", rows });
    expect(c.text).toContain("Day depends on the moon");
    const f = buildHolidayChecklist({ window: fasika2026, today: "2026-03-22", lang: "en", tenantName: "Shop", rows });
    expect(f.text).not.toContain("moon");
  });

  it("lists at most the requested number of items and counts the rest", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `Item ${i}`, qty: 100 - i }));
    const c = buildHolidayChecklist({ window: fasika2026, today: "2026-03-22", lang: "en", tenantName: "Shop", rows: many });
    expect(c.items).toHaveLength(8);
    expect(c.more).toBe(22);
    expect(c.text).toContain("+ 22 more");
  });

  it("stays under the message limit with long names", () => {
    const long = Array.from({ length: 20 }, (_, i) => ({ name: `${"x".repeat(500)}${i}`, qty: 1 + i }));
    const c = buildHolidayChecklist({ window: fasika2026, today: "2026-03-22", lang: "am", tenantName: "y".repeat(500), rows: long, maxItems: 20 });
    expect(c.text.length).toBeLessThanOrEqual(MAX_TEXT);
    expect(c.items.every((i) => Array.from(i.name).length <= 60)).toBe(true);
  });

  it("refuses a holiday already past", () => {
    expect(() => buildHolidayChecklist({ window: fasika2026, today: "2026-04-13", lang: "en", tenantName: "S", rows })).toThrow("holiday_in_past");
  });
});

describe("checklistNotification", () => {
  it("builds a telegram queue row and refuses a bad chat id", () => {
    const c = buildHolidayChecklist({ window: fasika2026, today: "2026-03-22", lang: "en", tenantName: "S", rows: [] });
    expect(checklistNotification(" 123456789 ", c)).toEqual({ channel: "telegram", to_addr: "123456789", body: c.text });
    expect(checklistNotification("-1001234", c).to_addr).toBe("-1001234");
    expect(() => checklistNotification("@someone", c)).toThrow("invalid_chat_id");
  });
});

describe("nextHolidayToPlan", () => {
  it("returns the nearest holiday with last year's window", () => {
    const p = nextHolidayToPlan("2026-04-11")!;
    expect(p.holiday.code).toBe("fasika");
    expect(p.window).toEqual(samePeriodLastYear("fasika", 2026));
    expect(nextHolidayToPlan("2026-03-25")!.holiday.code).toBe("siklet");
  });
  it("returns null when nothing is near", () => {
    expect(nextHolidayToPlan("2026-06-10")).toBeNull();
  });
  it("skips a moon holiday whose last-year date is not in the table", () => {
    // Eid al-Fitr 2025 is the first listed year, so 2025's has no "last year".
    const p = nextHolidayToPlan("2025-03-20", 12);
    expect(p?.holiday.code).not.toBe("eid_al_fitr");
  });
});
