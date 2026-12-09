import { RegisterDevice } from "./i2c.ts";

// Etapa 16.3: the BMI270 as its datasheet describes it (Bosch BST-BMI270-DS000): CHIP_ID 0x00
// reads 0x24 (5.2), the chip only measures after its 8 KB configuration file is loaded (4.3,
// "Quick start / initialization"): PWR_CONF.adv_power_save = 0, INIT_CTRL = 0, the file into
// INIT_DATA 0x5E at the word address in INIT_ADDR_0/1 (0x5B bits 3:0, 0x5C bits 11:4), then
// INIT_CTRL = 1; INTERNAL_STATUS 0x21 then reads 0x01 (init_ok) or 0x02 (init_err) in its
// message bits 3:0. Data: STATUS 0x03 (drdy_acc bit 7, drdy_gyr bit 6), ACC 0x0C–0x11 and GYR
// 0x12–0x17, little-endian (5.2); ranges in ACC_RANGE 0x41 and GYR_RANGE 0x43.
//
// The model checks the upload the way the chip does, only stricter so a student sees why: every
// byte written, at the right addresses, with advanced power save off, and the file must be
// Bosch's (its FNV-1a hash; the model does not carry the file itself).

/** FNV-1a (32 bits) of bmi270_config_file[] v2.86.1 (BMI270_SensorAPI v2.113.0). */
export const BMI270_CONFIG_FNV1A = 0x95bb75b5;
const CONFIG_SIZE = 8192;
const ACC_RANGES_G = [2, 4, 8, 16] as const;
const GYR_RANGES_DPS = [2000, 1000, 500, 250, 125] as const;

/** Why INTERNAL_STATUS reads init_err, for the interface and the tests. */
export type Bmi270InitProblem = "power-save-on" | "incomplete" | "wrong-file" | null;

export class Bmi270 extends RegisterDevice {
  static readonly CHIP_ID = 0x00;
  static readonly STATUS = 0x03;
  static readonly INTERNAL_STATUS = 0x21;
  static readonly INIT_CTRL = 0x59;
  static readonly INIT_ADDR_0 = 0x5b;
  static readonly INIT_DATA = 0x5e;
  static readonly PWR_CONF = 0x7c;
  static readonly PWR_CTRL = 0x7d;
  static readonly CMD = 0x7e;
  private config = new Uint8Array(CONFIG_SIZE);
  private written = new Uint8Array(CONFIG_SIZE);
  private offset = 0;
  private savingWhileLoading = false;
  private accel: [number, number, number] = [0, 0, 1];
  private gyro: [number, number, number] = [0, 0, 0];
  /** The last reason the upload failed, or null. */
  problem: Bmi270InitProblem = null;

  constructor(address: 0x68 | 0x69 = 0x68) {
    super(address);
    this.reset();
  }

  private reset(): void {
    for (let r = 0; r < 256; r++) this.poke(r, 0);
    this.poke(Bmi270.CHIP_ID, 0x24);
    this.poke(Bmi270.PWR_CONF, 0x03); // adv_power_save and fifo_self_wake on, as at power-up
    this.poke(0x40, 0xa8); // ACC_CONF reset value
    this.poke(0x41, 0x02); // ±8 g
    this.poke(0x42, 0xa9); // GYR_CONF
    this.poke(0x43, 0x00); // ±2000 dps
    this.config.fill(0);
    this.written.fill(0);
    this.offset = 0;
    this.savingWhileLoading = false;
    this.problem = null;
  }

  get initialised(): boolean {
    return (this.peek(Bmi270.INTERNAL_STATUS) & 0x0f) === 0x01;
  }

  /** Acceleration in g and rotation in degrees per second. */
  setMotion(values: Partial<Record<"ax" | "ay" | "az" | "gx" | "gy" | "gz", number>>): void {
    this.accel = [values.ax ?? this.accel[0], values.ay ?? this.accel[1], values.az ?? this.accel[2]];
    this.gyro = [values.gx ?? this.gyro[0], values.gy ?? this.gyro[1], values.gz ?? this.gyro[2]];
    this.refresh();
  }

  motion(): { accel: readonly number[]; gyro: readonly number[] } {
    return { accel: this.accel, gyro: this.gyro };
  }

  protected override nextPointer(reg: number): number {
    return reg === Bmi270.INIT_DATA ? reg : (reg + 1) & 0xff;
  }

  protected override onWrite(reg: number, value: number): void {
    if (reg === Bmi270.CMD && value === 0xb6) {
      this.reset();
      return;
    }
    if (reg === Bmi270.INIT_ADDR_0 || reg === Bmi270.INIT_ADDR_0 + 1) {
      const word = (this.peek(Bmi270.INIT_ADDR_0 + 1) << 4) | (this.peek(Bmi270.INIT_ADDR_0) & 0x0f);
      this.offset = word * 2;
    } else if (reg === Bmi270.INIT_DATA) {
      if (this.peek(Bmi270.PWR_CONF) & 0x01) this.savingWhileLoading = true;
      if (this.offset < CONFIG_SIZE) {
        this.config[this.offset] = value;
        this.written[this.offset] = 1;
      }
      this.offset++;
    } else if (reg === Bmi270.INIT_CTRL && value === 0x01) {
      this.finishUpload();
    } else if (reg === Bmi270.PWR_CTRL || reg === 0x41 || reg === 0x43) {
      this.refresh();
    }
  }

  private finishUpload(): void {
    let hash = 0x811c9dc5;
    for (const byte of this.config) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
    this.problem = this.savingWhileLoading
      ? "power-save-on"
      : this.written.includes(0)
        ? "incomplete"
        : hash !== BMI270_CONFIG_FNV1A
          ? "wrong-file"
          : null;
    this.poke(Bmi270.INTERNAL_STATUS, this.problem ? 0x02 : 0x01);
    this.refresh();
  }

  private refresh(): void {
    const on = this.initialised ? this.peek(Bmi270.PWR_CTRL) : 0;
    const accOn = (on & 0x04) !== 0;
    const gyrOn = (on & 0x02) !== 0;
    const accLsb = 32768 / (ACC_RANGES_G[this.peek(0x41) & 0x03] ?? 8);
    const gyrLsb = 32768 / (GYR_RANGES_DPS[this.peek(0x43) & 0x07] ?? 2000);
    const le16 = (reg: number, v: number) => {
      const w = Math.max(-32768, Math.min(32767, Math.round(v))) & 0xffff;
      this.poke(reg, w & 0xff);
      this.poke(reg + 1, w >> 8);
    };
    this.accel.forEach((g, i) => le16(0x0c + 2 * i, accOn ? g * accLsb : 0));
    this.gyro.forEach((d, i) => le16(0x12 + 2 * i, gyrOn ? d * gyrLsb : 0));
    this.poke(Bmi270.STATUS, (accOn ? 0x80 : 0) | (gyrOn ? 0x40 : 0));
  }
}
