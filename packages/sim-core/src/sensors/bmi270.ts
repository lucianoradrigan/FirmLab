import type { PowerSpan } from "../power.ts";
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
  protected override readonly timingName = "bmi270";
  /** Etapa 18.4, real mode: which sensors are running, since their enable. */
  private running = { acc: false, gyr: false };
  readonly powerModel = "bmi270";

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
    this.running = { acc: false, gyr: false };
    this.cancel("init");
    this.cancel("acc");
    this.cancel("gyr");
  }

  /**
   * Etapa 18.9: suspend until the firmware switches a sensor on (PWR_CTRL, after the config upload);
   * the accelerometer alone in low power with adv_power_save on and acc_filter_perf off (ACC_CONF
   * bit 7); both in performance mode with both filter_perf bits set, as after reset.
   */
  powerSpans(): readonly PowerSpan[] {
    const on = this.initialised ? this.stored(Bmi270.PWR_CTRL) : 0;
    const acc = (on & 0x04) !== 0;
    const gyr = (on & 0x02) !== 0;
    const perf = (reg: number) => (this.stored(reg) & 0x80) !== 0;
    let state = "suspend";
    if (acc && gyr) state = perf(0x40) && perf(0x42) ? "acc-gyr-performance" : "acc-gyr";
    else if (acc) state = (this.stored(Bmi270.PWR_CONF) & 0x01) !== 0 && !perf(0x40) ? "acc-low-power" : "acc";
    else if (gyr) state = "gyr";
    return [{ state, until: Infinity }];
  }

  get initialised(): boolean {
    return (this.stored(Bmi270.INTERNAL_STATUS) & 0x0f) === 0x01;
  }

  /** Acceleration in g and rotation in degrees per second. */
  setMotion(values: Partial<Record<"ax" | "ay" | "az" | "gx" | "gy" | "gz", number>>): void {
    this.accel = [values.ax ?? this.accel[0], values.ay ?? this.accel[1], values.az ?? this.accel[2]];
    this.gyro = [values.gx ?? this.gyro[0], values.gy ?? this.gyro[1], values.gz ?? this.gyro[2]];
    // Etapa 18.4: in real mode the data registers change at the next sample, not now.
    if (!this.real) this.refresh();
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
      // Etapa 18.4: the real chip does not acknowledge its address for ~1.8 ms after a reset.
      this.nackFor(this.stepUs("reset_a_respuesta"));
      return;
    }
    if (reg === Bmi270.INIT_ADDR_0 || reg === Bmi270.INIT_ADDR_0 + 1) {
      const word = (this.stored(Bmi270.INIT_ADDR_0 + 1) << 4) | (this.stored(Bmi270.INIT_ADDR_0) & 0x0f);
      this.offset = word * 2;
    } else if (reg === Bmi270.INIT_DATA) {
      if (this.stored(Bmi270.PWR_CONF) & 0x01) this.savingWhileLoading = true;
      if (this.offset < CONFIG_SIZE) {
        this.config[this.offset] = value;
        this.written[this.offset] = 1;
      }
      this.offset++;
    } else if (reg === Bmi270.INIT_CTRL && value === 0x01) {
      this.finishUpload();
    } else if (reg === Bmi270.PWR_CTRL || reg === 0x40 || reg === 0x41 || reg === 0x42 || reg === 0x43) {
      if (this.real) this.power();
      else this.refresh();
    }
  }

  /** Etapa 18.4, real mode: reading the data clears its drdy bit (the bench: 0x0C–0x17 clear drdy_acc). */
  protected override onRead(reg: number): void {
    if (!this.real) return;
    if (reg >= 0x0c && reg <= 0x11) this.poke(Bmi270.STATUS, this.stored(Bmi270.STATUS) & ~0x80);
    else if (reg >= 0x12 && reg <= 0x17) this.poke(Bmi270.STATUS, this.stored(Bmi270.STATUS) & ~0x40);
  }

  /** The output data rate in Hz of ACC_CONF (0x40) or GYR_CONF (0x42): 100 Hz at code 8, doubling per code. */
  private odrHz(confReg: number): number {
    return 100 * 2 ** ((this.stored(confReg) & 0x0f) - 8);
  }

  /** µs between two samples: the period the bench measured at 100 Hz (9.986 ms), scaled to the configured rate. */
  private periodUs(which: "acc" | "gyr"): number {
    const at100 = this.stepUs("periodo_drdy") ?? 10_000;
    return (at100 * 100) / this.odrHz(which === "acc" ? 0x40 : 0x42);
  }

  /**
   * Real mode: a sensor switched on gives its first data after the measured start-up (44 ms the
   * accelerometer, 54 ms the gyroscope), then one sample per period; before that its data reads 0
   * and its drdy bit is clear. Switched off, it stops.
   */
  private power(): void {
    const on = this.initialised ? this.stored(Bmi270.PWR_CTRL) : 0;
    for (const which of ["acc", "gyr"] as const) {
      const enabled = (on & (which === "acc" ? 0x04 : 0x02)) !== 0;
      if (enabled && !this.running[which]) {
        this.running[which] = true;
        const start = this.stepUs(which === "acc" ? "primer_dato_acc" : "primer_dato_gyr") ?? 0;
        this.scheduleAt(which, this.now() + start, (at) => this.sample(which, at));
      } else if (!enabled && this.running[which]) {
        this.running[which] = false;
        this.cancel(which);
        this.writeData(which, false);
        this.poke(Bmi270.STATUS, this.stored(Bmi270.STATUS) & ~(which === "acc" ? 0x80 : 0x40));
      }
    }
  }

  private sample(which: "acc" | "gyr", at: number): void {
    this.writeData(which, true);
    this.poke(Bmi270.STATUS, this.stored(Bmi270.STATUS) | (which === "acc" ? 0x80 : 0x40));
    this.scheduleAt(which, this.nextPeriod(at, this.periodUs(which)), (t) => this.sample(which, t));
  }

  /** The current motion into one sensor's data registers (zeros when it is off). */
  private writeData(which: "acc" | "gyr", on: boolean): void {
    const le16 = (reg: number, v: number) => {
      const w = Math.max(-32768, Math.min(32767, Math.round(v))) & 0xffff;
      this.poke(reg, w & 0xff);
      this.poke(reg + 1, w >> 8);
    };
    if (which === "acc") {
      const lsb = 32768 / (ACC_RANGES_G[this.stored(0x41) & 0x03] ?? 8);
      this.accel.forEach((g, i) => le16(0x0c + 2 * i, on ? g * lsb : 0));
    } else {
      const lsb = 32768 / (GYR_RANGES_DPS[this.stored(0x43) & 0x07] ?? 2000);
      this.gyro.forEach((d, i) => le16(0x12 + 2 * i, on ? d * lsb : 0));
    }
  }

  private finishUpload(): void {
    let hash = 0x811c9dc5;
    for (const byte of this.config) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
    const problem: Bmi270InitProblem = this.savingWhileLoading
      ? "power-save-on"
      : this.written.includes(0)
        ? "incomplete"
        : hash !== BMI270_CONFIG_FNV1A
          ? "wrong-file"
          : null;
    // Etapa 18.4: in real mode INTERNAL_STATUS reads 0x00 until the chip has taken the file (9.8 ms).
    const ready = this.stepUs("init_ok");
    if (ready !== undefined) this.poke(Bmi270.INTERNAL_STATUS, 0x00);
    this.scheduleAt("init", ready === undefined ? undefined : this.now() + ready, () => {
      this.problem = problem;
      this.poke(Bmi270.INTERNAL_STATUS, problem ? 0x02 : 0x01);
      if (this.real) this.power();
      else this.refresh();
    });
  }

  private refresh(): void {
    const on = this.initialised ? this.stored(Bmi270.PWR_CTRL) : 0;
    const accOn = (on & 0x04) !== 0;
    const gyrOn = (on & 0x02) !== 0;
    const accLsb = 32768 / (ACC_RANGES_G[this.stored(0x41) & 0x03] ?? 8);
    const gyrLsb = 32768 / (GYR_RANGES_DPS[this.stored(0x43) & 0x07] ?? 2000);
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
