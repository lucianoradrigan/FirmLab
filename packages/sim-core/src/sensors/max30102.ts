import type { I2cDevice } from "./i2c.ts";

// Línea P, cierre: Maxim's MAX30102 (19-7740, Rev 1): a red and an infrared LED, and one eye that counts
// the light that comes back. The page sets a finger and its pulse; the chip answers with its FIFO, at
// the rate, range and width the program chose. The figures of its registers are the sheet's; the finger,
// how much light it gives back and the shape of a beat are ILLUSTRATIVE. It gives no oxygen figure: the
// sheet has no curve for it, and this is not a medical device.

const FIFO_WR = 0x04;
const OVERFLOW = 0x05;
const FIFO_RD = 0x06;
const FIFO_DATA = 0x07;
const FIFO_CONFIG = 0x08;
const MODE = 0x09;
const SPO2 = 0x0a;
const LED1 = 0x0c;
const SLOTS = 0x11;
const TEMP = 0x1f;
const DEPTH = 32;
/** Table 6, page 19. */
const RATES = [50, 100, 200, 400, 800, 1000, 1600, 3200] as const;
/** The fastest rate each pulse width allows with both LEDs, table 11, and with one, table 12 (page 23). */
const FASTEST = { two: [1600, 1000, 800, 400], one: [3200, 1600, 1600, 1000] } as const;
/** Table 3, page 17. */
const AVERAGES = [1, 2, 4, 8, 16, 32, 32, 32] as const;
/** 0xFF is 51.0 mA: 0.2 mA a step (table 8, page 20). */
export const ledMa = (pa: number): number => pa * 0.2;
/** Full scale of each range, nA (table 5, page 18). */
export const RANGE_NA = [2048, 4096, 8192, 16_384] as const;

/** Illustrative: how the light that comes back dips with each beat, 0 to 1 along one beat. */
export function beat(phase: number): number {
  const x = phase - Math.floor(phase);
  const bump = (at: number, wide: number, high: number) => high * Math.exp(-(((x - at) / wide) ** 2));
  return bump(0.18, 0.09, 1) + bump(0.42, 0.1, 0.35);
}

export class Max30102 implements I2cDevice {
  readonly address = 0x57;
  private readonly now: () => number;
  private readonly regs = new Uint8Array(256);
  private fifo: number[][] = [];
  private pointer = 0;
  private fresh = false;
  /** Which byte of the oldest sample goes next. */
  private byte = 0;
  /** When it began to measure, and how many samples it has made. */
  private since = 0;
  private made = 0;
  private finger = true;
  private bpm = 72;
  private phase = 0;
  private phaseAt = 0;
  /** Samples nobody read in time. */
  lost = 0;

  constructor(now: () => number) {
    this.now = now;
    this.reset();
  }
  private reset(): void {
    this.regs.fill(0);
    this.regs[0xfe] = 0x03;
    this.regs[0xff] = 0x15;
    this.clear();
  }
  private clear(): void {
    this.fifo = [];
    this.byte = 0;
    this.since = this.now();
    this.made = 0;
  }
  set(finger: boolean, bpm: number): void {
    const t = this.now();
    this.phase += ((t - this.phaseAt) * this.bpm) / 60;
    this.phaseAt = t;
    this.finger = finger;
    this.bpm = bpm;
  }
  /** The LEDs of each sample, in order: 0 the red one, 1 the infrared one (tables 4 and 9). */
  private get leds(): readonly number[] {
    if (this.regs[MODE]! & 0x80) return [];
    const mode = this.regs[MODE]! & 7;
    if (mode === 2) return [0];
    if (mode === 3) return [0, 1];
    if (mode !== 7) return [];
    const [a, b] = [this.regs[SLOTS]!, this.regs[SLOTS + 1]!];
    return [a & 7, (a >> 4) & 7, b & 7, (b >> 4) & 7].filter((s) => s === 1 || s === 2).map((s) => s - 1);
  }
  get measuring(): boolean {
    return this.leds.length > 0;
  }
  /** Samples a second that reach the FIFO. */
  get rate(): number {
    const set = this.regs[SPO2]!;
    const fastest = FASTEST[this.leds.length > 1 ? "two" : "one"][set & 3]!;
    return Math.min(RATES[(set >> 2) & 7]!, fastest) / AVERAGES[this.regs[FIFO_CONFIG]! >> 5]!;
  }
  /** 65,536 counts at 2.4 mA (0x0C) in the 2,048 nA range (page 3), less with a lower current or a wider range. */
  private count(led: number, t: number): number {
    const current = ledMa(this.regs[LED1 + led]!) / 2.4;
    const range = RANGE_NA[0] / RANGE_NA[(this.regs[SPO2]! >> 5) & 3]!;
    const swing = led === 0 ? 0.008 : 0.016;
    const light = this.finger ? 1 - swing * beat(this.phase + ((t - this.phaseAt) * this.bpm) / 60) : 0.006;
    const bits = 3 - (this.regs[SPO2]! & 3);
    const counts = Math.min(0x3ffff, Math.round(65_536 * current * range * light));
    return (counts >> bits) << bits;
  }
  /** Makes the samples due since the last look. */
  private advance(): void {
    const { leds } = this;
    if (!leds.length) return;
    const due = Math.floor((this.now() - this.since) * this.rate + 1e-6);
    // A program stopped for long: only the last ones can still matter.
    if (due - this.made > 4 * DEPTH) {
      this.miss(due - this.made - 4 * DEPTH);
      this.made = due - 4 * DEPTH;
    }
    while (this.made < due) {
      this.made++;
      if (this.fifo.length === DEPTH) {
        this.miss(1);
        if (!(this.regs[FIFO_CONFIG]! & 0x10)) continue;
        this.fifo.shift();
        this.byte = 0;
        this.regs[FIFO_RD] = (this.regs[FIFO_RD]! + 1) % DEPTH;
      }
      const t = this.since + this.made / this.rate;
      this.fifo.push(leds.map((led) => this.count(led, t)));
      this.regs[FIFO_WR] = (this.regs[FIFO_WR]! + 1) % DEPTH;
    }
  }
  private miss(n: number): void {
    this.lost += n;
    this.regs[OVERFLOW] = Math.min(0x1f, this.regs[OVERFLOW]! + n);
  }
  begin(write: boolean): boolean {
    this.advance();
    this.fresh = write;
    return true;
  }
  write(byte: number): void {
    const v = byte & 0xff;
    if (this.fresh) {
      this.pointer = v;
      this.fresh = false;
      return;
    }
    const reg = this.pointer;
    if (reg !== FIFO_DATA) this.pointer = (reg + 1) & 0xff;
    if (reg === MODE && v & 0x40) return this.reset();
    if (reg <= 1 || reg >= 0xfe) return;
    this.regs[reg] = v;
    // Another mode, rate, width or average: it measures from now on with it.
    if (reg === FIFO_CONFIG || reg === MODE || reg === SPO2) {
      this.since = this.now();
      this.made = 0;
    }
    if ((reg === FIFO_WR || reg === FIFO_RD) && this.regs[FIFO_WR] === this.regs[FIFO_RD]) this.clear();
    if (reg === TEMP + 2 && v & 1) {
      this.regs[TEMP] = 27;
      this.regs[TEMP + 1] = 0;
      this.regs[TEMP + 2] = 0;
    }
  }
  read(): number {
    const reg = this.pointer;
    if (reg === FIFO_DATA) {
      const sample = this.fifo[0];
      if (!sample) return 0;
      const v = (sample[Math.floor(this.byte / 3)]! >> (16 - 8 * (this.byte % 3))) & 0xff;
      if (++this.byte === sample.length * 3) {
        this.byte = 0;
        this.fifo.shift();
        this.regs[FIFO_RD] = (this.regs[FIFO_RD]! + 1) % DEPTH;
        this.regs[OVERFLOW] = 0;
      }
      return v;
    }
    // After 0xFF it stays there (page 14).
    if (reg < 0xff) this.pointer = reg + 1;
    if (reg === 0) return this.fifo.length ? 0x40 : 0;
    return this.regs[reg]!;
  }
  end(): void {
    this.fresh = false;
  }
}
