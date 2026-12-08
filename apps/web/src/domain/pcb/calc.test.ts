import { describe, expect, it } from "vitest";
import {
  adcSettleTime,
  chargerCurrentMa,
  i2cResistanceWindow,
  i2cRiseTime,
  ldoLossW,
  rcCutoff,
  reflection,
  rs485IdleVoltage,
  traceBudget,
  traceWidthMm,
} from "./calc";

// test_serial_adc_battery_v9.py, case by case (assertAlmostEqual(places=n) ↔ toBeCloseTo(x, n)).
describe("serial_adc_battery_v9", () => {
  it("I2C window, local bus", () => {
    const { rMin, rMax, feasible } = i2cResistanceWindow(3.3, 0.4, 0.003, 300e-9, 100e-12);
    expect(rMin).toBeCloseTo(966.6666667, 5);
    expect(Math.abs(rMax - 3540.65856)).toBeLessThan(0.5);
    expect(feasible).toBe(true);
  });

  it("I2C window, with a cable", () => {
    const { rMin, rMax, feasible } = i2cResistanceWindow(3.3, 0.4, 0.003, 300e-9, 400e-12);
    expect(feasible).toBe(false);
    expect(rMax).toBeLessThan(rMin);
  });

  it("ADC settling and RC cutoff", () => {
    expect(adcSettleTime(10000, 10e-12, 12) * 1e6).toBeCloseTo(0.9011, 3);
    expect(rcCutoff(1000, 100e-9)).toBeCloseTo(1591.549, 2);
  });

  it("charger and LDO", () => {
    expect(chargerCurrentMa(10)).toBe(100);
    expect(ldoLossW(4.2, 3.3, 0.2)).toBeCloseTo(0.18, 7);
  });

  it("the cable sweep of main(): 50 pF per metre", () => {
    const rows = [0, 2, 4, 6].map((m) => i2cResistanceWindow(3.3, 0.4, 0.003, 300e-9, (100 + 50 * m) * 1e-12));
    expect(rows.map((r) => Math.round(r.rMax))).toEqual([3541, 1770, 1180, 885]);
    expect(rows.map((r) => r.feasible)).toEqual([true, true, true, false]);
  });

  it("refuses non-physical inputs like the Python does", () => {
    expect(() => i2cResistanceWindow(3.3, 0.4, 0, 300e-9, 100e-12)).toThrow(RangeError);
    expect(() => chargerCurrentMa(0)).toThrow(RangeError);
  });

  it("prints the worksheet's numbers", () => {
    expect(i2cRiseTime(2200, 100e-12) * 1e9).toBeCloseTo(186.4, 1);
    expect(rs485IdleVoltage(3.3, 390, 390, 60)).toBeCloseTo(0.236, 3);
    expect(ldoLossW(3.3, 4.2, 0.2)).toBe(0);
  });
});

// pcb_sizing.py's printed examples, and the handbook's worked method (unit 7.6).
describe("pcb_sizing", () => {
  it("one-way copper width at 70 °C", () => {
    expect(traceWidthMm(2.5, 60, 35, 50)).toBeCloseTo(1.762, 3);
  });

  it("the width it gives drops exactly the allowed voltage", () => {
    const w = traceWidthMm(2.5, 60, 35, 50);
    const { drop, loss } = traceBudget(2.5, 60, w, 35);
    expect(drop).toBeCloseTo(0.05, 9);
    expect(loss).toBeCloseTo(0.125, 9);
  });

  it("100 Ω on a 50 Ω line", () => {
    const { gamma, returnLossDb } = reflection(100, 50);
    expect(gamma).toBeCloseTo(0.3333, 4);
    expect(returnLossDb).toBeCloseTo(9.54, 2);
    expect(reflection(50, 50).returnLossDb).toBe(Number.POSITIVE_INFINITY);
  });
});
