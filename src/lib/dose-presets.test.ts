import { describe, expect, it } from "vitest";
import { checkRegimen, duplicateOf, moveSorts, nextSort, orderPresets, presetName, type DosePreset } from "./dose-presets";

const p = (over: Partial<DosePreset>): DosePreset => ({
  id: "a",
  qty: 1,
  unit: "tablet",
  timesPerDay: 3,
  food: "after",
  days: 5,
  active: true,
  sort: 100,
  ...over,
});

describe("presetName", () => {
  it("is short and stable", () => {
    expect(presetName(p({}))).toBe("1 tablet x3 after 5d");
    expect(presetName(p({ qty: 0.5, days: null, food: "any" }))).toBe("0.5 tablet x3 any");
    expect(presetName(p({ qty: 2.333333 }))).toBe("2.33 tablet x3 after 5d");
  });
});

describe("checkRegimen", () => {
  it("accepts a normal regimen", () => {
    expect(checkRegimen(p({}))).toBeNull();
    expect(checkRegimen(p({ days: null }))).toBeNull();
  });
  it("names the first bad field", () => {
    expect(checkRegimen(p({ qty: 0 }))).toBe("qty");
    expect(checkRegimen(p({ qty: 21 }))).toBe("qty");
    expect(checkRegimen(p({ timesPerDay: 7 }))).toBe("times");
    expect(checkRegimen(p({ days: 0 }))).toBe("days");
    expect(checkRegimen(p({ days: 91 }))).toBe("days");
    expect(checkRegimen(p({ unit: "spoon" as never }))).toBe("unit");
  });
});

describe("duplicateOf", () => {
  const list = [p({ id: "a" }), p({ id: "b", timesPerDay: 2 })];
  it("finds the same regimen", () => {
    expect(duplicateOf(list, p({}))?.id).toBe("a");
    expect(duplicateOf(list, p({ days: null }))).toBeNull();
  });
  it("ignores the one being edited", () => {
    expect(duplicateOf(list, p({}), "a")).toBeNull();
  });
});

describe("orderPresets / nextSort", () => {
  const list = [p({ id: "c", sort: 30, active: false }), p({ id: "b", sort: 20 }), p({ id: "a", sort: 10 })];
  it("orders shown before hidden", () => {
    const o = orderPresets(list);
    expect(o.shown.map((x) => x.id)).toEqual(["a", "b"]);
    expect(o.hidden.map((x) => x.id)).toEqual(["c"]);
  });
  it("puts a new one last", () => {
    expect(nextSort(list)).toBe(40);
    expect(nextSort([])).toBe(10);
    expect(nextSort([p({ sort: 10000 })])).toBe(10000);
  });
});

describe("moveSorts", () => {
  const p = (id: string, sort: number, active = true): DosePreset =>
    ({ id, sort, active, qty: 1, unit: "tablet", timesPerDay: 3, food: "after", days: 5 });

  it("swaps with the neighbour and renumbers the shown ones 10, 20, 30", () => {
    const list = [p("a", 10), p("b", 20), p("c", 30)];
    expect(moveSorts(list, "c", "up")).toEqual([{ id: "c", sort: 20 }, { id: "b", sort: 30 }]);
    expect(moveSorts(list, "a", "down")).toEqual([{ id: "b", sort: 10 }, { id: "a", sort: 20 }]);
  });

  it("does nothing at the ends, for hidden or unknown ones", () => {
    const list = [p("a", 10), p("b", 20), p("h", 5, false)];
    expect(moveSorts(list, "a", "up")).toEqual([]);
    expect(moveSorts(list, "b", "down")).toEqual([]);
    expect(moveSorts(list, "h", "down")).toEqual([]);
    expect(moveSorts(list, "zz", "up")).toEqual([]);
  });

  it("untangles equal sort values from the seed (all 100) into a real order", () => {
    const list = [p("a", 100), p("b", 100), p("c", 100)];
    expect(moveSorts(list, "b", "up")).toEqual([{ id: "b", sort: 10 }, { id: "a", sort: 20 }, { id: "c", sort: 30 }]);
  });
});
