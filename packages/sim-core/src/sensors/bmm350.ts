import { RegisterDevice } from "./i2c.ts";

// Etapa 16.3: the BMM350 magnetometer (Bosch BST-BMM350-DS001): CHIP_ID 0x00 reads 0x33; on
// I²C every read starts with two dummy bytes (the datasheet's "I²C read" timing: the driver
// skips them); the factory calibration is read word by word from OTP (OTP_CMD 0x50 = 0x20 |
// word, OTP_STATUS 0x55 bit 0 cmd_done, OTP_DATA 0x52/0x53); PMU_CMD 0x06 = 0x01 enters normal
// mode; INT_STATUS 0x30 (drdy bit 2) and X, Y, Z, T at 0x31–0x3C, 24 bits little-endian.
//
// Etapa 17.3: the OTP is the chip's (calibracion/<chip>.json, its 32 words) or, by default, all
// zeros. The model inverts the driver's compensation exactly (bmm350.c apply_otp and
// bmm350_read: nominal gains, then sensitivity, offset, temperature drift and cross-axis), so a
// driver reads back the field that was set, whatever the OTP. With zeros, offsets are 0,
// sensitivity 0 (+0.01 on Y), no cross-axis, and only Z drifts a little away from 23 °C.

const SCALE = 1000000 / 1048576;
const COMMON = (1 / 1.5) * 0.714607238769531;
/** µT per count on X/Y and Z (the API's update_default_coefiecents). */
const UT_PER_COUNT = [SCALE / (14.55 * 19.46 * COMMON), SCALE / (14.55 * 19.46 * COMMON), SCALE / (9.0 * 31.0 * COMMON)] as const;
const T_COUNTS = 0.00204 * COMMON * 1048576;

/** The coefficients the driver derives from the OTP words (bmm350.c apply_otp). */
export interface Bmm350Coefficients {
  readonly offset: readonly [number, number, number, number];
  readonly sens: readonly [number, number, number, number];
  readonly tco: readonly [number, number, number];
  readonly tcs: readonly [number, number, number];
  readonly dutT0: number;
  /** xy, yx, zx, zy. */
  readonly cross: readonly [number, number, number, number];
}

const sign = (v: number, bits: number) => {
  const half = 1 << (bits - 1);
  return v >= half ? v - 2 * half : v;
};
const f32 = Math.fround;

export function bmm350Coefficients(otp: readonly number[]): Bmm350Coefficients {
  const w = (i: number) => (otp[i] ?? 0) & 0xffff;
  const offX = w(0x0e) & 0x0fff;
  const offY = ((w(0x0e) & 0xf000) >> 4) + (w(0x0f) & 0x00ff);
  const offZ = (w(0x0f) & 0x0f00) + (w(0x10) & 0x00ff);
  const lo = (i: number) => sign(w(i) & 0xff, 8);
  const hi = (i: number) => sign((w(i) & 0xff00) >> 8, 8);
  return {
    offset: [sign(offX, 12), sign(offY, 12), sign(offZ, 12), f32(lo(0x0d) / 5)],
    sens: [f32(hi(0x10) / 256), f32(f32(lo(0x11) / 256) + f32(0.01)), f32(hi(0x11) / 256), f32(hi(0x0d) / 512)],
    tco: [f32(lo(0x12) / 32), f32(lo(0x13) / 32), f32(lo(0x14) / 32)],
    tcs: [f32(hi(0x12) / 16384), f32(hi(0x13) / 16384), f32(f32(hi(0x14) / 16384) - f32(0.0001))],
    dutT0: f32(f32(sign(w(0x18), 16) / 512) + 23),
    cross: [f32(lo(0x15) / 800), f32(hi(0x15) / 800), f32(lo(0x16) / 800), f32(hi(0x16) / 800)],
  };
}

/** What the driver computes from raw counts (X, Y, Z, T): µT and °C. */
export function bmm350Compensate(k: Bmm350Coefficients, raw: readonly number[]): { field: [number, number, number]; celsius: number } {
  const v = [0, 1, 2].map((i) => (raw[i] ?? 0) * (UT_PER_COUNT[i] ?? 1));
  const t = (raw[3] ?? 0) / T_COUNTS - 25.49;
  for (let i = 0; i < 3; i++) {
    const dt = t - k.dutT0;
    v[i] = ((v[i] ?? 0) * (1 + (k.sens[i] ?? 0)) + (k.offset[i] ?? 0) + (k.tco[i] ?? 0) * dt) / (1 + (k.tcs[i] ?? 0) * dt);
  }
  const [x = 0, y = 0, z = 0] = v;
  const [cxy, cyx, czx, czy] = k.cross;
  const den = 1 - cyx * cxy;
  return {
    field: [(x - cxy * y) / den, (y - cyx * x) / den, z + (x * (cyx * czy - czx) - y * (czy - cxy * czx)) / den],
    celsius: (1 + k.sens[3]) * t + k.offset[3],
  };
}

/** The raw counts a chip with these coefficients gives for a field (µT) and a temperature (°C). */
export function bmm350Raw(k: Bmm350Coefficients, field: readonly number[], celsius: number): [number, number, number, number] {
  const t = (celsius - k.offset[3]) / (1 + k.sens[3]);
  const [mx = 0, my = 0, mz = 0] = field;
  const [cxy, cyx, czx, czy] = k.cross;
  // Undo the cross-axis step: mx·den = x − cxy·y, my·den = y − cyx·x.
  const den = 1 - cyx * cxy;
  const x = (mx * den + cxy * my * den) / (1 - cxy * cyx);
  const y = my * den + cyx * x;
  const z = mz - (x * (cyx * czy - czx) - y * (czy - cxy * czx)) / den;
  const dt = t - k.dutT0;
  const raw = [x, y, z].map((c, i) => ((c * (1 + (k.tcs[i] ?? 0) * dt) - (k.tco[i] ?? 0) * dt - (k.offset[i] ?? 0)) / (1 + (k.sens[i] ?? 0))) / (UT_PER_COUNT[i] ?? 1));
  return [raw[0] ?? 0, raw[1] ?? 0, raw[2] ?? 0, (t + 25.49) * T_COUNTS];
}

const ZERO_OTP: readonly number[] = Array.from({ length: 32 }, () => 0);

export class Bmm350 extends RegisterDevice {
  static readonly CHIP_ID = 0x00;
  static readonly PMU_CMD = 0x06;
  static readonly INT_STATUS = 0x30;
  static readonly OTP_CMD = 0x50;
  static readonly OTP_STATUS = 0x55;
  static readonly CMD = 0x7e;
  private dummies = 0;
  private field: [number, number, number] = [20, 0, -40];
  private celsius = 23;
  private otp: readonly number[] = ZERO_OTP;
  private coefficients = bmm350Coefficients(ZERO_OTP);
  private raw: readonly number[] | null = null;

  constructor(address: 0x14 | 0x15 = 0x14) {
    super(address);
    this.reset();
  }

  private reset(): void {
    for (let r = 0; r < 256; r++) this.poke(r, 0);
    this.poke(Bmm350.CHIP_ID, 0x33);
  }

  /** Etapa 17.3: a real chip's 32 OTP words (calibracion/<chip>.json); the driver reads them at init. */
  setOtp(words: readonly number[]): void {
    this.otp = Array.from({ length: 32 }, (_, i) => (words[i] ?? 0) & 0xffff);
    this.coefficients = bmm350Coefficients(this.otp);
    this.refresh();
  }

  /** Etapa 17.3: raw counts of a capture (X, Y, Z, T), served as they are; null goes back to setField. */
  setRaw(raw: { mag_x_raw?: number; mag_y_raw?: number; mag_z_raw?: number; temp_raw?: number } | null): void {
    this.raw = raw ? [raw.mag_x_raw ?? 0, raw.mag_y_raw ?? 0, raw.mag_z_raw ?? 0, raw.temp_raw ?? 0] : null;
    this.refresh();
  }

  /** The magnetic field in µT on each axis (the Earth's: 25–65 µT) and the chip's temperature. */
  setField(values: Partial<Record<"mx" | "my" | "mz" | "celsius", number>>): void {
    this.field = [values.mx ?? this.field[0], values.my ?? this.field[1], values.mz ?? this.field[2]];
    this.celsius = values.celsius ?? this.celsius;
    this.refresh();
  }

  override begin(write: boolean): void {
    super.begin(write);
    this.dummies = write ? 0 : 2;
  }

  override read(): number {
    if (this.dummies > 0) {
      this.dummies--;
      return 0;
    }
    return super.read();
  }

  protected override onWrite(reg: number, value: number): void {
    if (reg === Bmm350.CMD && value === 0xb6) this.reset();
    if (reg === Bmm350.OTP_CMD && (value & 0xe0) === 0x20) {
      const word = this.otp[value & 0x1f] ?? 0;
      this.poke(0x52, word >> 8); // OTP_DATA_MSB, LSB
      this.poke(0x53, word & 0xff);
      this.poke(Bmm350.OTP_STATUS, 0x01);
    }
    if (reg === Bmm350.PMU_CMD) this.refresh();
  }

  private refresh(): void {
    const normal = this.peek(Bmm350.PMU_CMD) === 0x01;
    const le24 = (reg: number, v: number) => {
      const w = Math.max(-(1 << 23), Math.min((1 << 23) - 1, Math.round(v))) & 0xffffff;
      this.poke(reg, w & 0xff);
      this.poke(reg + 1, (w >> 8) & 0xff);
      this.poke(reg + 2, w >> 16);
    };
    const counts = this.raw ?? bmm350Raw(this.coefficients, this.field, this.celsius);
    counts.forEach((c, i) => le24(0x31 + 3 * i, normal ? c : 0));
    this.poke(Bmm350.INT_STATUS, normal ? 0x04 : 0);
  }
}

/**
 * Etapa 18.2 (D1): the coefficients under the names of a calibration file, the driver's fields
 * with their axis (offset_x… offset_t, sens_*, tco_*, tcs_*, dut_t0, cross_xy, cross_yx, cross_zx, cross_zy).
 */
export function bmm350CoefficientRecord(k: Bmm350Coefficients): Record<string, number> {
  const axes = ["x", "y", "z", "t"] as const;
  const out: Record<string, number> = {};
  k.offset.forEach((v, i) => (out[`offset_${axes[i]}`] = v));
  k.sens.forEach((v, i) => (out[`sens_${axes[i]}`] = v));
  k.tco.forEach((v, i) => (out[`tco_${axes[i]}`] = v));
  k.tcs.forEach((v, i) => (out[`tcs_${axes[i]}`] = v));
  out["dut_t0"] = k.dutT0;
  (["xy", "yx", "zx", "zy"] as const).forEach((a, i) => (out[`cross_${a}`] = k.cross[i] ?? 0));
  return out;
}
