import { describe, expect, it } from "vitest";
import { batteryHours, budget, digitsFor, figureOf, restingMode, shares, spanOf } from "./power-budget";

describe("the power budget", () => {
  it("matches the handbook's worked example (chapter 54.2)", () => {
    // 100 mA for 1 % of the time, 0.2 mA the rest: 1.198 mA; 2000 mAh → about 1669 h.
    const b = budget(
      [
        { ma: 100, seconds: 1 },
        { ma: 0.2, seconds: 99 },
      ],
      [],
    );
    expect(b?.totalMa).toBeCloseTo(1.198, 6);
    expect(batteryHours(2000, b?.totalMa ?? 0)).toBeCloseTo(1669.4, 1);
  });

  it("adds each load over the same cycle, and a constant draw", () => {
    const b = budget([{ ma: 10, seconds: 10 }], [{ activeMa: 1, restMa: 0.001, activeSeconds: 1 }], 0.5);
    expect(b?.chipMa).toBe(10);
    expect(b?.loadsMa[0]).toBeCloseTo((1 * 1 + 0.001 * 9) / 10, 9);
    expect(b?.totalMa).toBeCloseTo(10 + 0.1009 + 0.5, 9);
  });

  it("caps a load's active time at the cycle and ignores what is not a time", () => {
    const b = budget(
      [
        { ma: 5, seconds: 2 },
        { ma: 99, seconds: Number.NaN },
      ],
      [{ activeMa: 3, restMa: 1, activeSeconds: 50 }],
    );
    expect(b?.cycleSeconds).toBe(2);
    expect(b?.loadsMa[0]).toBe(3);
  });

  it("has no answer for an empty cycle or an empty battery", () => {
    expect(budget([], [])).toBeNull();
    expect(budget([{ ma: 5, seconds: 0 }], [])).toBeNull();
    expect(batteryHours(0, 5)).toBeNull();
    expect(batteryHours(1000, 0)).toBeNull();
  });

  it("takes the typical figure, else the maximum, and says which", () => {
    expect(figureOf({ typ: 3.1, max: 5 })).toEqual({ ma: 3.1, isMax: false });
    expect(figureOf({ max: 0.5 })).toEqual({ ma: 0.5, isMax: true });
    expect(figureOf({})).toBeUndefined();
  });

  it("writes a duration in hours, days or years", () => {
    expect(spanOf(30)).toEqual({ value: 30, unit: "h" });
    expect(spanOf(72)).toEqual({ value: 3, unit: "d" });
    expect(spanOf(24 * 365 * 2)).toEqual({ value: 2, unit: "y" });
  });

  it("splits the total into shares", () => {
    const b = budget([{ ma: 3, seconds: 1 }], [{ activeMa: 1, restMa: 1, activeSeconds: 1 }]);
    expect(b && shares(b)).toEqual({ chip: 0.75, loads: [0.25], extra: 0 });
  });

  it("rests an example cycle in the lowest mode that can still wake, not in power-off", () => {
    const modes = [
      { id: "active", ma: 340, keepsOn: ["cpu"] },
      { id: "deep-sleep", ma: 0.008, keepsOn: ["rtc"] },
      { id: "power-off", ma: 0.001, keepsOn: [] },
    ];
    expect(restingMode(modes)?.id).toBe("deep-sleep");
    expect(restingMode([{ id: "off", ma: 1, keepsOn: [] }])?.id).toBe("off");
    expect(restingMode([])).toBeUndefined();
  });

  it("gives fewer decimals to bigger figures", () => {
    expect([digitsFor(3.5), digitsFor(19.6), digitsFor(340)]).toEqual([2, 1, 0]);
  });
});
