import { describe, expect, it } from "vitest";
import { type BatterySpec, cellVolts, dutyLimit, freshBattery, fuseFor, LIPO_1500, maxAmps, packRange, runMinutes, sourceFit, stepBattery } from "./battery.ts";

const S3: BatterySpec = { ...LIPO_1500, cells: 3 };

describe("a LiPo pack (T2c.1)", () => {
  it("3S with 10 mΩ per cell drops 0.30 V at 10 A", () => {
    const s = stepBattery(freshBattery(S3), 10, 0, S3);
    expect(s.openVolts - s.volts).toBeCloseTo(0.3, 9);
  });
  it("1500 mAh of 20C gives 30 A, and says so above it", () => {
    expect(maxAmps(S3)).toBe(30);
    expect(stepBattery(freshBattery(S3), 30, 0, S3).flags).toEqual([]);
    expect(stepBattery(freshBattery(S3), 31, 0, S3).flags).toContain("over-current");
  });
  it("1500 mA for 30 minutes uses half, in one step or in many", () => {
    expect(stepBattery(freshBattery(S3), 1.5, 30 * 60_000, S3).soc).toBeCloseTo(0.5, 9);
    let s = freshBattery(S3);
    for (let i = 0; i < 1800; i++) s = stepBattery(s, 1.5, 1000, S3);
    expect(s.soc).toBeCloseTo(0.5, 9);
    expect(runMinutes(S3, 1.5)).toBe(60);
  });
  it("warns when low, cuts at 3.0 V per cell and never goes below empty", () => {
    expect(freshBattery(S3, 0.02).flags).toContain("low");
    const s = stepBattery(freshBattery(S3, 0.01), 5, 3_600_000, S3);
    expect(s.soc).toBe(0);
    expect(s.flags).toContain("cutoff");
  });
  it("a short is a short, and its curve only goes down with use", () => {
    expect(stepBattery(freshBattery(S3), 300, 0, S3).flags).toContain("short");
    for (let i = 1; i <= 100; i++) expect(cellVolts(i / 100)).toBeGreaterThanOrEqual(cellVolts((i - 1) / 100));
    expect(cellVolts(1)).toBe(4.2);
    expect(cellVolts(0)).toBe(3);
  });
});

describe("does the pack suit the load? (T2c.2: the plan's fifteen cases, computed)", () => {
  const loads = {
    "Uno VIN": { min: 7, max: 12 },
    "TB6612FNG VM": { min: 2.5, max: 13.5 },
    "A4988 VMOT": { min: 8, max: 35 },
    servo: { min: 4.8, max: 6 },
    "a board's 5V or 3V3": { min: 3, max: 5.5, forbidden: true },
  };
  const expected: Record<keyof typeof loads, readonly [string, string, string]> = {
    "Uno VIN": ["no/too-low", "warn/low-when-empty", "warn/high-when-full"],
    "TB6612FNG VM": ["ok/", "ok/", "tight/little-margin"],
    "A4988 VMOT": ["no/too-low", "no/too-low", "ok/"],
    servo: ["no/too-low", "no/too-high", "no/too-high"],
    "a board's 5V or 3V3": ["no/forbidden", "no/forbidden", "no/forbidden"],
  };
  for (const name of Object.keys(loads) as (keyof typeof loads)[])
    for (const cells of [1, 2, 3])
      it(`${name}, ${cells}S`, () => {
        const f = sourceFit(packRange(cells), loads[name]);
        expect(`${f.level}/${f.why}`).toBe(expected[name][cells - 1]);
      });
  it("a 6 V motor on a full 3S takes 47 % of duty", () => {
    // 6 / 12.6 = 47.6 %; rounded down, so it never goes over
    expect(Math.floor(dutyLimit(6, packRange(3).max) * 100)).toBe(47);
    expect(dutyLimit(6, 4.2)).toBe(1);
  });
  it("a fuse above the current and below what the pack gives", () => {
    expect(fuseFor(2, 30)).toBe(3);
    expect(fuseFor(29, 30)).toBeNull();
  });
});
