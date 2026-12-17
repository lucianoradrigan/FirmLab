import type { PowerSpan } from "../power.ts";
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

/** The calibration words, named as the driver's bme688_calib_t (par_t1 → t1). */
export interface Bme688Calibration {
  readonly t1: number; readonly t2: number; readonly t3: number;
  readonly p1: number; readonly p2: number; readonly p3: number; readonly p4: number; readonly p5: number;
  readonly p6: number; readonly p7: number; readonly p8: number; readonly p9: number; readonly p10: number;
  readonly h1: number; readonly h2: number; readonly h3: number; readonly h4: number; readonly h5: number;
  readonly h6: number; readonly h7: number;
  readonly g1: number; readonly g2: number; readonly g3: number;
  readonly resHeatVal: number; readonly resHeatRange: number;
}

/** A plausible calibration (the order of a real chip's), shared with the Python block's test. */
export const BME688_CALIBRATION: Bme688Calibration = {
  t1: 26000, t2: 26300, t3: 3,
  p1: 36500, p2: -10400, p3: 88, p4: 7200, p5: -60, p6: 30, p7: 35, p8: -4000, p9: -2900, p10: 30,
  h1: 760, h2: 1020, h3: 0, h4: 45, h5: 20, h6: 120, h7: -100,
  g1: -40, g2: -9000, g3: 18, resHeatVal: 40, resHeatRange: 1,
};
type Cal = Bme688Calibration;

/** The register addresses of the calibration bytes (what a chip's NVM dump holds). */
export const BME688_CALIBRATION_REGISTERS: readonly number[] = [
  ...Array.from({ length: 0xa1 - 0x8a }, (_, i) => 0x8a + i),
  ...Array.from({ length: 0xef - 0xe1 }, (_, i) => 0xe1 + i),
  0x00, 0x02,
];

/**
 * Etapa 17.3: a chip's calibration from its register bytes, decoded as the driver does
 * (bme688.c read_calibration). Missing bytes read 0. 0x00 is res_heat_val, 0x02 bits 5:4 res_heat_range.
 */
export function bme688CalibrationFromRegisters(bytes: Readonly<Record<number, number>>): Bme688Calibration {
  const b = (r: number) => (bytes[r] ?? 0) & 0xff;
  const s8 = (r: number) => (b(r) << 24) >> 24;
  const u16 = (r: number) => b(r) | (b(r + 1) << 8);
  const s16 = (r: number) => (u16(r) << 16) >> 16;
  return {
    t1: u16(0xe9), t2: s16(0x8a), t3: s8(0x8c),
    p1: u16(0x8e), p2: s16(0x90), p3: s8(0x92), p4: s16(0x94), p5: s16(0x96), p6: s8(0x99), p7: s8(0x98),
    p8: s16(0x9c), p9: s16(0x9e), p10: b(0xa0),
    h1: (b(0xe3) << 4) | (b(0xe2) & 0x0f), h2: (b(0xe1) << 4) | (b(0xe2) >> 4),
    h3: s8(0xe4), h4: s8(0xe5), h5: s8(0xe6), h6: b(0xe7), h7: s8(0xe8),
    g1: s8(0xed), g2: s16(0xeb), g3: s8(0xee),
    resHeatVal: s8(0x00), resHeatRange: (b(0x02) >> 4) & 0x03,
  };
}

/**
 * The same from coefficients: named as sim-core and calibration files v1 do (t1…, resHeatVal,
 * resHeatRange: D1, Etapa 18.2), or as Bosch's API (par_t1…, res_heat_val, res_heat_range).
 * Missing ones are 0.
 */
export function bme688CalibrationFromCoefficients(c: Readonly<Record<string, number>>): Bme688Calibration {
  if ("t1" in c) {
    const k = (name: keyof Bme688Calibration) => c[name] ?? 0;
    return {
      t1: k("t1"), t2: k("t2"), t3: k("t3"),
      p1: k("p1"), p2: k("p2"), p3: k("p3"), p4: k("p4"), p5: k("p5"), p6: k("p6"), p7: k("p7"), p8: k("p8"), p9: k("p9"), p10: k("p10"),
      h1: k("h1"), h2: k("h2"), h3: k("h3"), h4: k("h4"), h5: k("h5"), h6: k("h6"), h7: k("h7"),
      g1: k("g1"), g2: k("g2"), g3: k("g3"), resHeatVal: k("resHeatVal"), resHeatRange: k("resHeatRange"),
    };
  }
  const v = (k: string) => c[k] ?? 0;
  const par = (k: string) => v(`par_${k}`);
  return {
    t1: par("t1"), t2: par("t2"), t3: par("t3"),
    p1: par("p1"), p2: par("p2"), p3: par("p3"), p4: par("p4"), p5: par("p5"), p6: par("p6"), p7: par("p7"),
    p8: par("p8"), p9: par("p9"), p10: par("p10"),
    h1: par("h1"), h2: par("h2"), h3: par("h3"), h4: par("h4"), h5: par("h5"), h6: par("h6"), h7: par("h7"),
    g1: par("gh1") || par("g1"), g2: par("gh2") || par("g2"), g3: par("gh3") || par("g3"),
    resHeatVal: v("res_heat_val"), resHeatRange: v("res_heat_range"),
  };
}

/** The raw codes of one measurement, as a capture keeps them (contract §5: adc_temp…). */
export interface Bme688Raw {
  readonly adc_temp?: number;
  readonly adc_press?: number;
  readonly adc_hum?: number;
  readonly adc_gas?: number;
  readonly gas_range?: number;
}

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
  private cal: Cal;
  private raw: Bme688Raw | null = null;
  /** How many forced measurements the firmware asked for (a test checks it waited for each). */
  measurements = 0;
  protected override readonly timingName = "bme688";
  /** Etapa 18.4: the first heated measurement after a reset reads heat_stab_r = 0 on the real chip. */
  private heaterSettled = false;
  readonly powerModel = "bme688";
  /** Etapa 18.9: the last forced measurement, in µs: measuring T, P and H until `tph`, heating until `end`. */
  private window: { readonly tph: number; readonly end: number } | null = null;

  constructor(address: 0x76 | 0x77 = 0x77, calibration: Cal = BME688_CALIBRATION) {
    super(address);
    this.cal = calibration;
    this.reset();
  }

  /** Etapa 17.3: a real chip's calibration (calibracion/<chip>.json): its NVM is what the driver reads. */
  setCalibration(calibration: Cal): void {
    this.cal = calibration;
    this.writeNvm();
  }

  calibration(): Cal {
    return this.cal;
  }

  /**
   * Etapa 17.3: the raw codes of a capture, served as they are (the chip's calibration makes them
   * read back what the chip measured); null goes back to the values set with setEnvironment.
   */
  setRaw(raw: Bme688Raw | null): void {
    this.raw = raw;
  }

  /**
   * Etapa 18.4: in real mode the chip answers its address during the reset (the bench saw no NACK)
   * but reads 0 until it is back, 0.22 ms later on the IM-V2.
   */
  private reset(): void {
    for (let r = 0; r < 256; r++) this.poke(r, 0);
    this.heaterSettled = false;
    this.window = null;
    this.cancel("medicion");
    const back = this.stepUs("reset_a_respuesta");
    this.scheduleAt("reset", back === undefined ? undefined : this.now() + back, () => {
      this.poke(Bme688.CHIP_ID, 0x61);
      this.poke(0xf0, 0x01); // variant_id: BME688 (the BME680 reads 0x00)
      this.writeNvm();
    });
  }

  /** The calibration bytes, where the chip keeps them (read-only to the driver). */
  private writeNvm(): void {
    const k = this.cal;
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
    if (reg === Bme688.CTRL_MEAS && (value & 0x03) === 0x01) this.startMeasurement();
  }

  /** gas_wait_0 (0x64) in ms: bits 5:0 times 1, 4, 16 or 64 (bits 7:6). */
  private gasWaitMs(): number {
    const v = this.stored(0x64);
    return (v & 0x3f) * ([1, 4, 16, 64][v >> 6] ?? 1);
  }

  /**
   * Etapa 18.4: how long a forced measurement takes in real mode. Without the heater, what the
   * bench measured (16.1 ms at os_t ×2, os_p ×4, os_h ×1); with it, that plus the heater's
   * gas_wait plus the extra time measured with 300 °C for 100 ms (118.9 − 16.1 − 100 ms).
   */
  measurementUs(): number | undefined {
    const bare = this.stepUs("medicion_forzada_sin_calentador");
    if (bare === undefined) return undefined;
    if ((this.stored(Bme688.CTRL_GAS_1) & 0x20) === 0) return bare;
    const heated = this.stepUs("medicion_forzada_con_calentador") ?? bare;
    const extra = Math.max(0, heated - bare - 100_000);
    return bare + this.gasWaitMs() * 1000 + extra;
  }

  /**
   * A forced measurement starts: meas_status_0 says measuring (bit 5, and gas_measuring, bit 6,
   * with the heater) and new_data goes to 0; field 0 keeps the previous measurement until this one
   * lands. In ideal mode it lands at once, as before Etapa 18.
   */
  private startMeasurement(): void {
    const duration = this.measurementUs();
    if (duration !== undefined) {
      const heating = (this.stored(Bme688.CTRL_GAS_1) & 0x20) !== 0;
      this.poke(Bme688.MEAS_STATUS_0, 0x20 | (heating ? 0x40 : 0));
      const now = this.now();
      const bare = this.stepUs("medicion_forzada_sin_calentador") ?? duration;
      this.window = { tph: now + Math.min(bare, duration), end: now + duration };
    }
    // The chip samples the air when the measurement starts (temperature first): the values of that
    // moment, even if the page changes them before the result lands.
    const env = { ...this.env };
    const raw = this.raw;
    this.scheduleAt("medicion", duration === undefined ? undefined : this.now() + duration, () => this.measure(env, raw));
  }

  /**
   * Etapa 18.9: asleep between measurements; during a forced one, measuring T, P and H (the bench's
   * time without the heater) and then, with the heater on, heating for the rest. In ideal timing a
   * measurement takes no time, so it costs nothing here.
   */
  powerSpans(): readonly PowerSpan[] {
    const w = this.window;
    const sleep = { state: "sleep", until: Infinity };
    if (!w) return [sleep];
    return w.end > w.tph ? [{ state: "measuring", until: w.tph }, { state: "heating", until: w.end }, sleep] : [{ state: "measuring", until: w.tph }, sleep];
  }

  /** One forced measurement: the raw codes into field 0, new_data set, back to sleep. */
  private measure(env = this.env, raw = this.raw): void {
    const k = this.cal;
    this.measurements++;
    const tAdc = raw?.adc_temp ?? invert((a) => bme688Temperature(k, a).centi, Math.round(env.celsius * 100), 250000, 800000, true);
    const { tFine } = bme688Temperature(k, tAdc);
    const pAdc = raw?.adc_press ?? invert((a) => bme688Pressure(k, tFine, a), Math.round(env.hpa * 100), 150000, 800000, false);
    const hAdc = raw?.adc_hum ?? invert((a) => bme688Humidity(k, tFine, a), Math.round(env.rh * 1000), 0, 65535, true);
    this.poke(0x1f, pAdc >> 12); this.poke(0x20, (pAdc >> 4) & 0xff); this.poke(0x21, (pAdc & 0x0f) << 4);
    this.poke(0x22, tAdc >> 12); this.poke(0x23, (tAdc >> 4) & 0xff); this.poke(0x24, (tAdc & 0x0f) << 4);
    this.poke(0x25, hAdc >> 8); this.poke(0x26, hAdc & 0xff);
    const heating = (this.stored(Bme688.CTRL_GAS_1) & 0x20) !== 0;
    let gasLsb = 0;
    if (heating && raw?.adc_gas !== undefined) {
      const range = (raw.gas_range ?? 0) & 0x0f;
      this.poke(0x2c, raw.adc_gas >> 2);
      gasLsb = ((raw.adc_gas & 0x03) << 6) | 0x30 | range;
    } else if (heating) {
      // The range whose ADC code lands mid-scale: the most resolution for that resistance.
      let best = { range: 0, adc: 0, err: Infinity };
      for (let range = 0; range < 16; range++) {
        const adc = invert((a) => bme688Gas(a, range), env.gasOhm, 0, 1023, false);
        const err = Math.abs(bme688Gas(adc, range) - env.gasOhm) + (adc < 64 || adc > 960 ? 1e9 : 0);
        if (err < best.err) best = { range, adc, err };
      }
      this.poke(0x2c, best.adc >> 2);
      gasLsb = ((best.adc & 0x03) << 6) | 0x30 | best.range; // gas_valid_r and heat_stab_r
    }
    // Etapa 18.4: the first heated measurement after a reset is not stable yet (heat_stab_r = 0), as
    // the bench saw on the IM-V2: the heater had not reached its temperature.
    if (heating && this.real && !this.heaterSettled) gasLsb &= ~0x10;
    if (heating) this.heaterSettled = true;
    this.poke(0x2d, gasLsb);
    this.poke(Bme688.MEAS_STATUS_0, 0x80);
    this.poke(Bme688.CTRL_MEAS, this.stored(Bme688.CTRL_MEAS) & 0xfc); // back to sleep mode
  }
}
