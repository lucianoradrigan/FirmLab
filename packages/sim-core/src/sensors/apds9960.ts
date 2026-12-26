import type { I2cDevice } from "./i2c.ts";

// Línea P, P3: Broadcom's APDS-9960: how near something is, how much light there is, and which way a
// hand passed. The page sets a distance, a light and a swipe; the chip answers with its counts, at the
// gains the program chose and after the time each measurement takes.

const ENABLE = 0x80;
const ATIME = 0x81;
const PPULSE = 0x8e;
const CONTROL = 0x8f;
const GPENTH = 0xa0;
const GCONF1 = 0xa2;
const GCONF4 = 0xab;
/** Its registers after power-up (register set, page 19). */
const RESET: Readonly<Record<number, number>> = { [ATIME]: 0xff, 0x83: 0xff, 0x8d: 0x40, [PPULSE]: 0x40, 0x90: 0x01, 0x92: 0xab, 0xa6: 0x40 };

export const SWIPES = ["up", "down", "left", "right"] as const;
export type Swipe = (typeof SWIPES)[number];
/** One pass of a hand: what the four diodes see, the first one it reaches rising before its opposite. */
export function swipeData(way: Swipe, samples = 24): number[][] {
  const bump = (i: number, at: number) => Math.round(180 * Math.exp(-(((i - at) / 4) ** 2)));
  const [first, last, middle] = [9, 14, 11.5];
  return Array.from({ length: samples }, (_, i) => {
    const seen = { up: bump(i, middle), down: bump(i, middle), left: bump(i, middle), right: bump(i, middle) };
    const other: Record<Swipe, Swipe> = { up: "down", down: "up", left: "right", right: "left" };
    seen[way] = bump(i, first);
    seen[other[way]] = bump(i, last);
    return [seen.up, seen.down, seen.left, seen.right];
  });
}

export class Apds9960 implements I2cDevice {
  readonly address = 0x39;
  private readonly now: () => number;
  private readonly regs = new Uint8Array(256);
  private pointer = 0;
  private fresh = false;
  private fifo: number[][] = [];
  private since = 0;
  private mm = 200;
  private lux = 200;
  /** Swipes nobody caught: the gesture engine was off. */
  missed = 0;

  constructor(now: () => number) {
    this.now = now;
    for (const [reg, v] of Object.entries(RESET)) this.regs[Number(reg)] = v;
  }
  set(mm: number, lux: number): void {
    this.mm = Math.max(1, mm);
    this.lux = Math.max(0, lux);
  }
  private on(bit: number): boolean {
    return (this.regs[ENABLE]! & 1) === 1 && ((this.regs[ENABLE]! >> bit) & 1) === 1;
  }
  get proximityOn(): boolean {
    return this.on(2);
  }
  get gesturesOn(): boolean {
    return this.on(6) && this.on(2);
  }
  swipe(way: Swipe): void {
    if (!this.gesturesOn || this.regs[GPENTH]! >= 180) {
      this.missed++;
      return;
    }
    this.fifo = swipeData(way);
  }
  /** 120 counts from a grey card at 100 mm with 8 pulses of 8 µs, 100 mA and gain 4 (page 5), falling with the square. */
  private proximity(): number {
    const control = this.regs[CONTROL]!;
    const pulse = this.regs[PPULSE]!;
    const gain = 2 ** ((control >> 2) & 3) / 4;
    const led = 1 / 2 ** (control >> 6);
    const light = (((pulse & 0x3f) + 1) / 8) * (2 ** (pulse >> 6) / 2);
    return Math.min(255, Math.round(120 * gain * led * light * (100 / this.mm) ** 2));
  }
  /** 23.6 counts for each µW/cm² at gain 16 in 100 ms (page 4); a lux of 560 nm light is 0.146 of them. */
  private light(share: number): number {
    const steps = 256 - this.regs[ATIME]!;
    const gain = 4 ** (this.regs[CONTROL]! & 3) / 16;
    return Math.min(65535, 1025 * steps, Math.round(this.lux * 0.1464 * 23.6 * gain * ((steps * 2.78) / 100) * share));
  }
  begin(write: boolean): boolean {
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
    if (this.pointer === ENABLE && v !== this.regs[ENABLE]) this.since = this.now();
    this.regs[this.pointer] = v;
    if (this.pointer === GCONF4 && v & 4) this.fifo = [];
    this.pointer = (this.pointer + 1) & 0xff;
  }
  read(): number {
    const reg = this.pointer;
    // The gesture FIFO is four registers read round and round, a dataset each time.
    this.pointer = reg === 0xff ? 0xfc : (reg + 1) & 0xff;
    const after = this.now() - this.since;
    const seen = this.on(1) && after >= (256 - this.regs[ATIME]!) * 2.78e-3;
    if (reg >= 0x94 && reg <= 0x9b) {
      const v = seen ? this.light([1, 0.36, 0.34, 0.3][(reg - 0x94) >> 1]!) : 0;
      return reg & 1 ? v >> 8 : v & 0xff;
    }
    if (reg === 0x9c) return this.proximityOn && after >= 0.002 ? this.proximity() : 0;
    if (reg === 0x93) return (seen ? 1 : 0) | (this.proximityOn && after >= 0.002 ? 2 : 0) | (this.fifo.length ? 4 : 0);
    if (reg === 0xae) return this.fifo.length;
    if (reg === 0xaf) return this.fifo.length >= [1, 4, 8, 16][this.regs[GCONF1]! >> 6]! ? 1 : 0;
    if (reg >= 0xfc) {
      const v = this.fifo[0]?.[reg - 0xfc] ?? 0;
      if (reg === 0xff) this.fifo.shift();
      return v;
    }
    return this.regs[reg]!;
  }
  end(): void {
    this.fresh = false;
  }
}
