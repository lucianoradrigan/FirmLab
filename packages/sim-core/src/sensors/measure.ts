import type { I2cDevice } from "./i2c.ts";
import { RegisterDevice } from "./i2c.ts";

// Línea P, P3: the I²C chips that measure something the page sets: a temperature, light, a distance,
// four voltages, a current. Each keeps the time its data sheet gives for a measurement, on the clock it
// is handed (seconds): read too soon, it answers as the real one does, with the last value or a NACK.

type Now = () => number;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const signed = (v: number): number => (v & 0x8000 ? v - 0x10000 : v);

/** A chip whose registers are words, the high byte first, behind an 8-bit pointer (TI's monitors and ADCs). */
abstract class WordDevice implements I2cDevice {
  readonly address: number;
  protected pointer = 0;
  private sent: number[] = [];
  private half = 0;
  constructor(address: number) {
    this.address = address;
  }
  protected abstract word(reg: number): number;
  protected abstract put(reg: number, value: number): void;
  begin(write: boolean): boolean {
    if (write) this.sent = [];
    else this.half = 0;
    return true;
  }
  write(byte: number): void {
    if (this.sent.push(byte & 0xff) === 1) this.pointer = byte & 0xff;
    else if (this.sent.length === 3) this.put(this.pointer, (this.sent[1]! << 8) | this.sent[2]!);
  }
  read(): number {
    const v = this.word(this.pointer) & 0xffff;
    return this.half++ % 2 === 0 ? v >> 8 : v & 0xff;
  }
  end(): void {}
}

/** SHT3x's checksum: CRC-8, polynomial 0x31, from 0xFF (section 4.12). */
export function sht31Crc(high: number, low: number): number {
  let crc = 0xff;
  for (const byte of [high, low]) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x31) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}

/** SHT31: single shots at its three repeatabilities, its status and its heater's bit. */
export class Sht31 implements I2cDevice {
  readonly address: number;
  private readonly now: Now;
  private celsius = 23;
  private rh = 45;
  private command: number[] = [];
  private out: number[] = [];
  private readyAt = Number.NEGATIVE_INFINITY;
  private waiting = false;
  heater = false;
  /** Reads refused because the measurement was not ready. */
  early = 0;
  constructor(now: Now, address = 0x44) {
    this.now = now;
    this.address = address;
  }
  set(celsius: number, rh: number): void {
    this.celsius = clamp(celsius, -40, 125);
    this.rh = clamp(rh, 0, 100);
  }
  private words(...values: number[]): number[] {
    return values.flatMap((v) => [v >> 8, v & 0xff, sht31Crc(v >> 8, v & 0xff)]);
  }
  begin(write: boolean): boolean {
    if (write) {
      this.command = [];
      return true;
    }
    if (this.waiting) {
      if (this.now() < this.readyAt) {
        this.early++;
        return false;
      }
      this.waiting = false;
      this.out = this.words(Math.round(((this.celsius + 45) / 175) * 65535), Math.round((this.rh / 100) * 65535));
    }
    return this.out.length > 0;
  }
  write(byte: number): void {
    if (this.command.push(byte & 0xff) !== 2) return;
    const code = (this.command[0]! << 8) | this.command[1]!;
    // Table 4: 15, 6 and 4 ms at most, for high, medium and low repeatability; the stretching ones too.
    const ms = { 0x2400: 15, 0x240b: 6, 0x2416: 4, 0x2c06: 0, 0x2c0d: 0, 0x2c10: 0 }[code];
    this.out = [];
    if (ms !== undefined) {
      this.waiting = true;
      this.readyAt = this.now() + ms / 1000;
    } else if (code === 0xf32d) this.out = this.words(this.heater ? 0x2000 : 0);
    else if (code === 0x306d || code === 0x3066) this.heater = code === 0x306d;
    else if (code === 0x30a2) {
      this.heater = false;
      this.waiting = false;
    }
  }
  read(): number {
    return this.out.shift() ?? 0xff;
  }
  end(): void {}
}

/** BH1750: its modes, its measurement time register, and the 1.2 counts for each lux. */
export class Bh1750 implements I2cDevice {
  readonly address: number;
  private readonly now: Now;
  private lux = 300;
  private mode = 0;
  private startedAt = 0;
  private mt = 69;
  private data = 0;
  private half = 0;
  powered = false;
  constructor(now: Now, address = 0x23) {
    this.now = now;
    this.address = address;
  }
  set(lux: number): void {
    this.lux = Math.max(0, lux);
  }
  /** Whether it is at its highest count: the light is more than it can tell. */
  get full(): boolean {
    return this.powered && this.counts() >= 0xffff;
  }
  private counts(): number {
    const twice = (this.mode & 0x0f) === 0x01 ? 2 : 1;
    const step = (this.mode & 0x0f) === 0x03 ? 4 : 1;
    const n = this.lux * 1.2 * twice * (this.mt / 69);
    return Math.min(0xffff, Math.floor(n / step) * step);
  }
  private settle(): void {
    if (!this.mode) return;
    const each = ((this.mode & 0x0f) === 0x03 ? 0.016 : 0.12) * (this.mt / 69);
    if (this.now() - this.startedAt < each) return;
    this.data = this.counts();
    if (this.mode & 0x20) {
      this.mode = 0;
      this.powered = false; // one time: it goes to sleep by itself
    }
  }
  begin(write: boolean): boolean {
    this.settle();
    if (!write) this.half = 0;
    return true;
  }
  write(byte: number): void {
    const op = byte & 0xff;
    if (op === 0x00) {
      this.powered = false;
      this.mode = 0;
    } else if (op === 0x01) this.powered = true;
    else if (op === 0x07) this.data = this.powered ? 0 : this.data;
    else if ([0x10, 0x11, 0x13, 0x20, 0x21, 0x23].includes(op)) {
      this.powered = true;
      this.mode = op;
      this.startedAt = this.now();
    } else if ((op & 0xf8) === 0x40) this.mt = clamp(((op & 0x07) << 5) | (this.mt & 0x1f), 31, 254);
    else if ((op & 0xe0) === 0x60) this.mt = clamp((this.mt & 0xe0) | (op & 0x1f), 31, 254);
  }
  read(): number {
    return this.half++ === 0 ? this.data >> 8 : this.data & 0xff;
  }
  end(): void {}
}

/** VL53L0X: a single ranging with the settings it wakes up with. Its data sheet gives only the reference
 * registers (table 5); the others are those of ST's own driver. */
export class Vl53l0x extends RegisterDevice {
  static readonly START = 0x00;
  static readonly CLEAR = 0x0b;
  static readonly INTERRUPT = 0x13;
  static readonly STATUS = 0x14;
  static readonly MM = 0x1e;
  private readonly seconds: Now;
  private mm = 400;
  private readyAt: number | null = null;
  constructor(now: Now) {
    super(0x29, { 0xc0: 0xee, 0xc1: 0xaa, 0xc2: 0x10 });
    this.seconds = now;
  }
  set(mm: number): void {
    this.mm = Math.max(0, mm);
  }
  private finish(): void {
    if (this.readyAt === null || this.seconds() < this.readyAt) return;
    this.readyAt = null;
    // Past what it sees nothing comes back: ST's driver reports 8190 mm with another range status.
    const seen = this.mm <= 2000;
    this.poke(Vl53l0x.START, 0);
    this.poke(Vl53l0x.INTERRUPT, 0x04);
    this.poke(Vl53l0x.STATUS, ((seen ? 11 : 4) << 3) | 1);
    this.poke16(Vl53l0x.MM, seen ? this.mm : 8190);
  }
  override begin(write: boolean): boolean {
    this.finish();
    return super.begin(write);
  }
  protected override onWrite(reg: number, value: number): void {
    if (reg === Vl53l0x.START && value & 1) {
      this.readyAt = this.seconds() + 0.033; // the default timing budget, section 5.4
      this.poke(Vl53l0x.INTERRUPT, 0);
      this.poke(Vl53l0x.STATUS, 0);
    } else if (reg === Vl53l0x.CLEAR) this.poke(Vl53l0x.INTERRUPT, 0);
  }
}

/** ADS1115: four inputs, six ranges, eight speeds; one conversion at a time or all the time. */
export class Ads1115 extends WordDevice {
  static readonly RANGES = [6.144, 4.096, 2.048, 1.024, 0.512, 0.256, 0.256, 0.256] as const;
  static readonly RATES = [8, 16, 32, 64, 128, 250, 475, 860] as const;
  private readonly now: Now;
  private readonly volts = [0, 0, 0, 0];
  private config = 0x8583;
  private data = 0;
  private limits: [number, number] = [0x8000, 0x7fff];
  private doneAt: number | null = null;
  constructor(now: Now, address = 0x48) {
    super(address);
    this.now = now;
  }
  set(channel: number, volts: number): void {
    if (channel in this.volts) this.volts[channel] = volts;
  }
  get range(): number {
    return Ads1115.RANGES[(this.config >> 9) & 7]!;
  }
  /** Whether the input it is on goes past its range: the count stays at the end. */
  get clipped(): boolean {
    return Math.abs(this.input()) > this.range;
  }
  private input(): number {
    const mux = (this.config >> 12) & 7;
    const [plus, minus] = ([[0, 1], [0, 3], [1, 3], [2, 3], [0, -1], [1, -1], [2, -1], [3, -1]] as const)[mux]!;
    return this.volts[plus]! - (minus < 0 ? 0 : this.volts[minus]!);
  }
  private period(): number {
    return 1 / Ads1115.RATES[(this.config >> 5) & 7]!;
  }
  private settle(): void {
    if (this.doneAt === null || this.now() < this.doneAt) return;
    this.data = clamp(Math.round((this.input() / this.range) * 32768), -32768, 32767) & 0xffff;
    this.doneAt = this.config & 0x0100 ? null : this.now() + this.period();
  }
  protected word(reg: number): number {
    this.settle();
    if ((reg & 3) === 0) return this.data;
    if ((reg & 3) === 1) return (this.config & 0x7fff) | (this.config & 0x0100 && this.doneAt === null ? 0x8000 : 0);
    return this.limits[(reg & 3) - 2]!;
  }
  protected put(reg: number, value: number): void {
    if ((reg & 3) === 1) {
      this.config = value;
      if (value & 0x8000 || !(value & 0x0100)) this.doneAt = this.now() + this.period();
    } else if ((reg & 3) > 1) this.limits[(reg & 3) - 2] = value;
  }
}

/** What the INA219 and the INA226 share: a resistor's few millivolts, a bus voltage, and a calibration. */
interface MonitorSpec {
  readonly reset: number;
  readonly shuntLsb: number;
  readonly shuntMax: number;
  readonly scale: number;
  readonly power: number;
  readonly busWord: (volts: number) => number;
  readonly busMax: number;
  readonly ids?: Readonly<Record<number, number>>;
}
const INA219: MonitorSpec = { reset: 0x399f, shuntLsb: 10e-6, shuntMax: 0.32, scale: 4096, power: 5000, busMax: 26, busWord: (v) => (Math.round(v / 0.004) << 3) | 0x02 };
const INA226: MonitorSpec = { reset: 0x4127, shuntLsb: 2.5e-6, shuntMax: 0.08192, scale: 2048, power: 20000, busMax: 36, busWord: (v) => Math.round(v / 0.00125), ids: { 0xfe: 0x5449, 0xff: 0x2260 } };

export class PowerMonitor extends WordDevice {
  private readonly spec: MonitorSpec;
  private readonly ohms: number;
  private config: number;
  private calibration = 0;
  private amps = 0;
  private volts = 0;
  private constructor(spec: MonitorSpec, ohms: number, address: number) {
    super(address);
    this.spec = spec;
    this.ohms = ohms;
    this.config = spec.reset;
  }
  static ina219(ohms = 0.1, address = 0x40): PowerMonitor {
    return new PowerMonitor(INA219, ohms, address);
  }
  static ina226(ohms = 0.1, address = 0x40): PowerMonitor {
    return new PowerMonitor(INA226, ohms, address);
  }
  set(volts: number, amps: number): void {
    this.volts = clamp(volts, 0, this.spec.busMax);
    this.amps = amps;
  }
  /** The resistor's voltage. */
  get shunt(): number {
    return this.amps * this.ohms;
  }
  /** The current is more than the resistor lets it measure. */
  get over(): boolean {
    return Math.abs(this.shunt) > this.spec.shuntMax;
  }
  get calibrated(): boolean {
    return this.calibration !== 0;
  }
  private shuntWord(): number {
    return clamp(Math.round(clamp(this.shunt, -this.spec.shuntMax, this.spec.shuntMax) / this.spec.shuntLsb), -32768, 32767) & 0xffff;
  }
  private currentWord(): number {
    return clamp(Math.trunc((signed(this.shuntWord()) * this.calibration) / this.spec.scale), -32768, 32767) & 0xffff;
  }
  protected word(reg: number): number {
    if (reg === 0) return this.config;
    if (reg === 1) return this.shuntWord();
    if (reg === 2) return this.spec.busWord(this.volts);
    const bus = this.spec === INA219 ? this.spec.busWord(this.volts) >> 3 : this.spec.busWord(this.volts);
    if (reg === 3) return Math.min(0xffff, Math.trunc((Math.abs(signed(this.currentWord())) * bus) / this.spec.power));
    if (reg === 4) return this.currentWord();
    if (reg === 5) return this.calibration;
    return this.spec.ids?.[reg] ?? 0;
  }
  protected put(reg: number, value: number): void {
    if (reg === 0) {
      this.config = value & 0x8000 ? this.spec.reset : value;
      if (value & 0x8000) this.calibration = 0;
    } else if (reg === 5) this.calibration = this.spec === INA219 ? value & 0xfffe : value & 0x7fff;
  }
}

const bcd = (v: number): number => (Math.floor(v / 10) << 4) | v % 10;
const fromBcd = (v: number): number => (v >> 4) * 10 + (v & 0x0f);

/** DS3231: a calendar in BCD that goes on with the clock, its thermometer, and the flag that says it stopped. */
export class Ds3231 extends RegisterDevice {
  static readonly STATUS = 0x0f;
  static readonly TEMP = 0x11;
  private readonly seconds: Now;
  private since = 0;
  private from = Date.UTC(2000, 0, 1);
  constructor(now: Now) {
    super(0x68, { 0x0e: 0x1c, 0x0f: 0x88 });
    this.seconds = now;
    this.since = now();
    this.show();
  }
  /** The date and time it has, as text. */
  get text(): string {
    return new Date(this.time()).toISOString().slice(0, 19).replace("T", " ");
  }
  /** Its oscillator stopped at some moment: the time is not to be trusted. */
  get stopped(): boolean {
    return (this.stored(Ds3231.STATUS) & 0x80) !== 0;
  }
  setTemperature(celsius: number): void {
    const quarters = clamp(Math.round(celsius * 4), -512, 511) & 0x3ff;
    this.poke(Ds3231.TEMP, quarters >> 2);
    this.poke(Ds3231.TEMP + 1, (quarters & 3) << 6);
  }
  /** Without its battery, when the board was switched off: it starts from the beginning. */
  forget(): void {
    this.from = Date.UTC(2000, 0, 1);
    this.since = this.seconds();
    this.poke(Ds3231.STATUS, this.stored(Ds3231.STATUS) | 0x80);
    this.show();
  }
  private time(): number {
    return this.from + Math.floor(this.seconds() - this.since) * 1000;
  }
  private show(): void {
    const d = new Date(this.time());
    [d.getUTCSeconds(), d.getUTCMinutes(), d.getUTCHours(), d.getUTCDay() + 1, d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear() % 100].forEach((v, reg) => this.poke(reg, bcd(v)));
  }
  override begin(write: boolean): boolean {
    this.show();
    return super.begin(write);
  }
  protected override nextPointer(reg: number): number {
    return reg >= 0x12 ? 0 : reg + 1;
  }
  protected override onWrite(reg: number, value: number): void {
    if (reg > 0x06) {
      if (reg === Ds3231.STATUS) this.poke(reg, value & 0x88);
      return;
    }
    // Writing any of them sets the time it goes on from: the others are as they were.
    const r = (i: number, mask: number) => fromBcd(this.stored(i) & mask);
    const at = Date.UTC(2000 + r(6, 0xff), Math.max(1, r(5, 0x1f)) - 1, Math.max(1, r(4, 0x3f)), r(2, 0x3f), r(1, 0x7f), r(0, 0x7f));
    this.from = at;
    this.since = this.seconds();
  }
}
