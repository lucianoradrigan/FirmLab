import { RegisterDevice } from "./i2c.ts";

// Línea T, T2d.3: the AS5600 magnetic angle sensor (ams AS5600 data sheet, register map): address 0x36,
// RAW ANGLE at 0x0C (high) and 0x0D, ANGLE at 0x0E, STATUS 0x0B with MD (bit 5, a magnet is there), ML
// (bit 4, too weak) and MH (bit 3, too strong), AGC 0x1A. 12 bits: 360° / 4096 = 0.0879° a count.

export const AS5600_COUNTS = 4096;
export type Magnet = "none" | "weak" | "good" | "strong";

export class As5600 extends RegisterDevice {
  static readonly STATUS = 0x0b;
  static readonly RAW = 0x0c;
  static readonly ANGLE = 0x0e;
  static readonly AGC = 0x1a;
  constructor() {
    super(0x36);
    this.set(0, "good");
  }
  /** The magnet's angle, in turns, and how strong its field is. `noise` in counts. */
  set(turns: number, magnet: Magnet, noise = 0): void {
    const raw = (((Math.floor((turns - Math.floor(turns)) * AS5600_COUNTS) + Math.round(noise)) % AS5600_COUNTS) + AS5600_COUNTS) % AS5600_COUNTS;
    for (const at of [As5600.RAW, As5600.ANGLE]) {
      this.poke(at, raw >> 8);
      this.poke(at + 1, raw & 0xff);
    }
    this.poke(As5600.STATUS, magnet === "none" ? 0 : 0x20 | (magnet === "weak" ? 0x10 : magnet === "strong" ? 0x08 : 0));
    // the gain settles in the middle of its range with a good magnet (0–255 at 5 V)
    this.poke(As5600.AGC, magnet === "good" ? 128 : magnet === "strong" ? 0 : 255);
  }
}
