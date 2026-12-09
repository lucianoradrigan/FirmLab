import { RegisterDevice } from "./i2c.ts";

// Etapa 16.3: the BME688 as its datasheet describes it (Bosch BST-BME688-DS000): chip_id 0xD0
// reads 0x61 (5.3.4), soft reset is 0xB6 at 0xE0 (5.3.1.1), the calibration words sit at
// 0x8A–0xA0, 0xE1–0xEE and 0x00–0x02 (table of section 3.3 / the BME68x API), forced mode is
// mode = 01 in ctrl_meas 0x74 (5.3.1.3), and one measurement lands in field 0: meas_status_0
// 0x1D (new_data bit 7), press 0x1F–0x21, temp 0x22–0x24, hum 0x25–0x26, gas 0x2C–0x2D (5.3.4).
//
// The student sets °C, hPa, %RH and ohms. The model turns them into the raw ADC values a chip
// with its calibration would give, by inverting the datasheet's integer compensation (3.3.1–
// 3.3.3, 3.4.1): the same integer maths the C driver runs, here with JavaScript's int32 ops, so
// a driver reads back exactly what was set (to the ADC's resolution).

/** A plausible calibration (the order of a real chip's), shared with the Python block's test. */
export const BME688_CALIBRATION = {
  t1: 26000, t2: 26300, t3: 3,
  p1: 36500, p2: -10400, p3: 88, p4: 7200, p5: -60, p6: 30, p7: 35, p8: -4000, p9: -2900, p10: 30,
  h1: 760, h2: 1020, h3: 0, h4: 45, h5: 20, h6: 120, h7: -100,
  g1: -40, g2: -9000, g3: 18, resHeatVal: 40, resHeatRange: 1,
} as const;
type Cal = typeof BME688_CALIBRATION;

const trunc = (a: number, b: number) => Math.trunc(a / b);

/** Temperature in 0.01 °C and t_fine (3.3.1). */
export function bme688Temperature(k: Cal, adc: number): { centi: number; tFine: number } {
  const var1 = (adc >> 3) - (k.t1 << 1);
  const var2 = Math.floor((var1 * k.t2) / 2048);
  let var3 = Math.floor(((var1 >> 1) * (var1 >> 1)) / 4096);
  var3 = Math.floor((var3 * (k.t3 << 4)) / 16384);
  const tFine = (var2 + var3) | 0;
  return { centi: (tFine * 5 + 128) >> 8, tFine };
}

/** Pressure in Pa (3.3.2), int32 as in C. */
export function bme688Pressure(k: Cal, tFine: number, adc: number): number {
  let var1 = (tFine >> 1) - 64000;
  let var2 = (Math.imul(Math.imul(var1 >> 2, var1 >> 2) >> 11, k.p6)) >> 2;
  var2 = (var2 + (Math.imul(var1, k.p5) << 1)) | 0;
  var2 = ((var2 >> 2) + (k.p4 << 16)) | 0;
  var1 = ((Math.imul(Math.imul(var1 >> 2, var1 >> 2) >> 13, k.p3 << 5) >> 3) + (Math.imul(k.p2, var1) >> 1)) | 0;
  var1 = var1 >> 18;
  var1 = Math.imul(32768 + var1, k.p1) >> 15;
  if (var1 === 0) return 0;
  let press = (1048576 - adc) >>> 0;
  press = Math.imul((press - ((var2 >> 12) >>> 0)) >>> 0, 3125) >>> 0;
  press = press >= 1 << 30 ? (Math.floor(press / (var1 >>> 0)) << 1) >>> 0 : Math.floor(((press << 1) >>> 0) / (var1 >>> 0)) >>> 0;
  const p = press | 0;
  const v1 = Math.imul(k.p9, Math.imul(p >> 3, p >> 3) >> 13) >> 12;
  const v2 = Math.imul(p >> 2, k.p8) >> 13;
  const v3 = Math.imul(Math.imul(Math.imul(p >> 8, p >> 8), p >> 8), k.p10) >> 17;
  return (p + ((v1 + v2 + v3 + (k.p7 << 7)) >> 4)) | 0;
}

/** Humidity in 0.001 %RH (3.3.3), clamped to 0–100 %. */
export function bme688Humidity(k: Cal, tFine: number, adc: number): number {
  const ts = (tFine * 5 + 128) >> 8;
  const var1 = adc - (k.h1 << 4) - (trunc(ts * k.h3, 100) >> 1);
  const var2 = (k.h2 * (trunc(ts * k.h4, 100) + trunc((ts * trunc(ts * k.h5, 100)) >> 6, 100) + (1 << 14))) >> 10;
  const var3 = Math.imul(var1, var2);
  let var4 = k.h6 << 7;
  var4 = (var4 + trunc(ts * k.h7, 100)) >> 4;
  const var5 = Math.imul(var3 >> 14, var3 >> 14) >> 10;
  const var6 = Math.imul(var4, var5) >> 1;
  const hum = Math.imul((var3 + var6) >> 10, 1000) >> 12;
  return Math.max(0, Math.min(100000, hum));
}

/** Gas resistance in ohms (3.4.1, the BME688 formula). */
export function bme688Gas(adc: number, range: number): number {
  const var1 = 262144 >> range;
  const var2 = 4096 + (adc - 512) * 3;
  return Math.floor((10000 * var1) / var2) * 100;
}

/**
 * The ADC code in [lo, hi] whose value is closest to `target`, for `f` monotonic there. The
 * range matters: at the ends of the 20-bit scale the integer formulas overflow (the chip never
 * gets there: 300–1100 hPa, -40–85 °C), and a search over them lands on nonsense.
 */
function invert(f: (adc: number) => number, target: number, lo: number, hi: number, rising: boolean): number {
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (f(mid) >= target === rising) hi = mid;
    else lo = mid;
  }
  return Math.abs(f(lo) - target) <= Math.abs(f(hi) - target) ? lo : hi;
}

export class Bme688 extends RegisterDevice {
  static readonly CHIP_ID = 0xd0;
  static readonly CTRL_MEAS = 0x74;
  static readonly CTRL_GAS_1 = 0x71;
  static readonly MEAS_STATUS_0 = 0x1d;
  static readonly RESET = 0xe0;
  private env = { celsius: 22, hpa: 1013.25, rh: 45, gasOhm: 50000 };
  /** How many forced measurements the firmware asked for (a test checks it waited for each). */
  measurements = 0;

  constructor(address: 0x76 | 0x77 = 0x77) {
    super(address);
    this.reset();
  }

  private reset(): void {
    const k = BME688_CALIBRATION;
    for (let r = 0; r < 256; r++) this.poke(r, 0);
    this.poke(Bme688.CHIP_ID, 0x61);
    this.poke(0xf0, 0x01); // variant_id: BME688 (the BME680 reads 0x00)
    const le16 = (reg: number, v: number) => {
      this.poke(reg, v & 0xff);
      this.poke(reg + 1, (v >> 8) & 0xff);
    };
    le16(0x8a, k.t2); this.poke(0x8c, k.t3);
    le16(0x8e, k.p1); le16(0x90, k.p2); this.poke(0x92, k.p3); le16(0x94, k.p4); le16(0x96, k.p5);
    this.poke(0x98, k.p7); this.poke(0x99, k.p6); le16(0x9c, k.p8); le16(0x9e, k.p9); this.poke(0xa0, k.p10);
    this.poke(0xe1, k.h2 >> 4); this.poke(0xe2, ((k.h2 & 0x0f) << 4) | (k.h1 & 0x0f)); this.poke(0xe3, k.h1 >> 4);
    this.poke(0xe4, k.h3); this.poke(0xe5, k.h4); this.poke(0xe6, k.h5); this.poke(0xe7, k.h6); this.poke(0xe8, k.h7);
    le16(0xe9, k.t1); le16(0xeb, k.g2); this.poke(0xed, k.g1); this.poke(0xee, k.g3);
    this.poke(0x00, k.resHeatVal); this.poke(0x02, k.resHeatRange << 4);
  }

  /** What it measures: °C, hPa, %RH and the gas sensor's resistance in ohms. */
  setEnvironment(values: Partial<Record<"celsius" | "hpa" | "rh" | "gasOhm", number | undefined>>): void {
    this.env = {
      celsius: values.celsius ?? this.env.celsius,
      hpa: values.hpa ?? this.env.hpa,
      rh: values.rh ?? this.env.rh,
      gasOhm: values.gasOhm ?? this.env.gasOhm,
    };
  }

  environment(): { celsius: number; hpa: number; rh: number; gasOhm: number } {
    return this.env;
  }

  protected override onWrite(reg: number, value: number): void {
    if (reg === Bme688.RESET && value === 0xb6) this.reset();
    if (reg === Bme688.CTRL_MEAS && (value & 0x03) === 0x01) this.measure();
  }

  /** One forced measurement: the raw codes into field 0, new_data set, back to sleep. */
  private measure(): void {
    const k = BME688_CALIBRATION;
    this.measurements++;
    const tAdc = invert((a) => bme688Temperature(k, a).centi, Math.round(this.env.celsius * 100), 250000, 800000, true);
    const { tFine } = bme688Temperature(k, tAdc);
    const pAdc = invert((a) => bme688Pressure(k, tFine, a), Math.round(this.env.hpa * 100), 150000, 800000, false);
    const hAdc = invert((a) => bme688Humidity(k, tFine, a), Math.round(this.env.rh * 1000), 0, 65535, true);
    this.poke(0x1f, pAdc >> 12); this.poke(0x20, (pAdc >> 4) & 0xff); this.poke(0x21, (pAdc & 0x0f) << 4);
    this.poke(0x22, tAdc >> 12); this.poke(0x23, (tAdc >> 4) & 0xff); this.poke(0x24, (tAdc & 0x0f) << 4);
    this.poke(0x25, hAdc >> 8); this.poke(0x26, hAdc & 0xff);
    const heating = (this.peek(Bme688.CTRL_GAS_1) & 0x20) !== 0;
    let gasLsb = 0;
    if (heating) {
      // The range whose ADC code lands mid-scale: the most resolution for that resistance.
      let best = { range: 0, adc: 0, err: Infinity };
      for (let range = 0; range < 16; range++) {
        const adc = invert((a) => bme688Gas(a, range), this.env.gasOhm, 0, 1023, false);
        const err = Math.abs(bme688Gas(adc, range) - this.env.gasOhm) + (adc < 64 || adc > 960 ? 1e9 : 0);
        if (err < best.err) best = { range, adc, err };
      }
      this.poke(0x2c, best.adc >> 2);
      gasLsb = ((best.adc & 0x03) << 6) | 0x30 | best.range; // gas_valid_r and heat_stab_r
    }
    this.poke(0x2d, gasLsb);
    this.poke(Bme688.MEAS_STATUS_0, 0x80);
    this.poke(Bme688.CTRL_MEAS, this.peek(Bme688.CTRL_MEAS) & 0xfc); // back to sleep mode
  }
}
