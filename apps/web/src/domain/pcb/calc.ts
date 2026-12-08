// The PCB handbook's first-order calculators (packs/courses/pcb-v12/source/examples/calculators:
// pcb_sizing.py and serial_adc_battery_v9.py), ported one to one: same formulas, same constants,
// same test cases (calc.test.ts). Educational budgets: they do not replace datasheets, field
// solvers or IPC-2152 thermal ratings, and the pages that use them say so. SI units throughout.

/** Copper resistivity at 20 °C (Ω·m) and its temperature coefficient (1/K). */
export const RHO20 = 1.72e-8;
export const ALPHA_CU = 0.0039;
/** ln(0.7 / 0.3): the 30–70 % rise of a single-pole RC, as a multiple of RC. */
export const RISE_30_70 = 0.8473;

export const copperRho = (tempC: number) => RHO20 * (1 + ALPHA_CU * (tempC - 20));

/** Trace width (mm) so that `length` of copper carrying `current` drops at most `allowedV`. */
export function traceWidthMm(current: number, lengthMm: number, thicknessUm: number, allowedMv: number, tempC = 70) {
  return (1e3 * copperRho(tempC) * (lengthMm * 1e-3) * current) / (thicknessUm * 1e-6 * (allowedMv * 1e-3));
}

/** Resistance (Ω), drop (V) and loss (W) of a straight trace. */
export function traceBudget(current: number, lengthMm: number, widthMm: number, thicknessUm: number, tempC = 70) {
  const r = (copperRho(tempC) * lengthMm * 1e-3) / (widthMm * 1e-3 * thicknessUm * 1e-6);
  return { r, drop: r * current, loss: r * current * current };
}

export interface I2cWindow {
  readonly rMin: number;
  readonly rMax: number;
  readonly feasible: boolean;
}

/** Simplified 30–70 % lumped-RC I²C pull-up window: the sink current sets the floor, the rise time the ceiling. */
export function i2cResistanceWindow(vdd: number, volMax: number, iolMin: number, trMax: number, busCap: number): I2cWindow {
  if (iolMin <= 0 || busCap <= 0 || trMax <= 0) throw new RangeError("currents, capacitance and rise time must be positive");
  const rMin = (vdd - volMax) / iolMin;
  const rMax = trMax / (RISE_30_70 * busCap);
  return { rMin, rMax, feasible: rMin <= rMax };
}

export const i2cRiseTime = (r: number, cap: number) => RISE_30_70 * r * cap;

/** Ideal unloaded RS-485 fail-safe divider (ignores receiver leakage and tolerances). */
export const rs485IdleVoltage = (vcc: number, rUp: number, rDown: number, rDiff: number) => (vcc * rDiff) / (rUp + rDiff + rDown);

/** Illustrative full-scale step → half-LSB settling of a single-pole sample-and-hold. */
export const adcSettleTime = (r: number, c: number, bits: number) => r * c * Math.log(2 ** (bits + 1));

export const rcCutoff = (r: number, c: number) => 1 / (2 * Math.PI * r * c);

/** MCP73831's approximate programmed charge current (mA) for RPROG in kΩ. */
export function chargerCurrentMa(rProgKohm: number) {
  if (rProgKohm <= 0) throw new RangeError("RPROG must be positive");
  return 1000 / rProgKohm;
}

/** Approximate LDO pass-element heat (W), neglecting ground current. */
export const ldoLossW = (vIn: number, vOut: number, load: number) => Math.max(vIn - vOut, 0) * load;

/** Reflection coefficient of a load on a line, and its return loss (dB). */
export function reflection(zLoad: number, z0: number) {
  const gamma = (zLoad - z0) / (zLoad + z0);
  return { gamma, returnLossDb: gamma === 0 ? Number.POSITIVE_INFINITY : -20 * Math.log10(Math.abs(gamma)) };
}
