// Línea P, P2.1: a 16 × 2 character LCD (HD44780) behind a PCF8574 I²C expander, as the usual backpack
// wires it: P0 RS, P1 R/W, P2 E, P3 backlight, P4–P7 D4–D7. The controller takes a nibble at each fall
// of E; it wakes up with an 8-bit bus and 0x2 (function set) turns it to 4 bits (HD44780U, figure 24).
// Instructions: table 6. Memory: line 1 at 0x00, line 2 at 0x40, 40 characters each.
import type { I2cDevice } from "./i2c.ts";

const RS = 1;
const E = 4;
const LIGHT = 8;
const LINE = 40;

export class Lcd1602 implements I2cDevice {
  readonly address: number;
  private port = 0;
  private fourBits = false;
  private high: number | null = null;
  private readonly memory = [new Array<number>(LINE).fill(0x20), new Array<number>(LINE).fill(0x20)];
  private readonly glyphs = new Uint8Array(64);
  private at = 0;
  private glyphAt: number | null = null;
  private step = 1;
  private shiftsWithEntry = false;
  private shift = 0;
  shown = false;
  constructor(address = 0x27) {
    this.address = address;
  }
  begin(): boolean {
    return true;
  }
  end(): void {}
  read(): number {
    return this.port;
  }
  get light(): boolean {
    return (this.port & LIGHT) !== 0;
  }
  write(byte: number): void {
    const fell = (this.port & E) !== 0 && (byte & E) === 0;
    const [nibble, rs] = [this.port >> 4, (this.port & RS) !== 0];
    this.port = byte;
    if (!fell) return;
    if (!this.fourBits) return this.instruction(nibble << 4);
    if (this.high === null) {
      this.high = nibble;
      return;
    }
    const whole = (this.high << 4) | nibble;
    this.high = null;
    if (rs) this.put(whole);
    else this.instruction(whole);
  }
  private put(byte: number): void {
    if (this.glyphAt !== null) {
      this.glyphs[this.glyphAt] = byte & 0x1f;
      this.glyphAt = (this.glyphAt + 1) & 0x3f;
      return;
    }
    const [line, col] = [this.at >= 0x40 ? 1 : 0, this.at & 0x3f];
    if (col < LINE) this.memory[line]![col] = byte;
    this.move(this.step);
    if (this.shiftsWithEntry) this.shift = (this.shift + this.step + LINE) % LINE;
  }
  /** The address after the last of a line is the first of the other (HD44780U, figure 5). */
  private move(by: number): void {
    const flat = ((this.at >= 0x40 ? LINE : 0) + (this.at & 0x3f) + by + 2 * LINE) % (2 * LINE);
    this.at = flat >= LINE ? 0x40 + flat - LINE : flat;
  }
  private instruction(c: number): void {
    if (c & 0x80) {
      this.at = c & 0x7f;
      this.glyphAt = null;
    } else if (c & 0x40) this.glyphAt = c & 0x3f;
    else if (c & 0x20) {
      const four = (c & 0x10) === 0;
      if (four !== this.fourBits) this.high = null;
      this.fourBits = four;
    } else if (c & 0x10) {
      const by = c & 0x04 ? 1 : -1;
      if (c & 0x08) this.shift = (this.shift - by + LINE) % LINE;
      else this.move(by);
    } else if (c & 0x08) this.shown = (c & 0x04) !== 0;
    else if (c & 0x04) {
      this.step = c & 0x02 ? 1 : -1;
      this.shiftsWithEntry = (c & 0x01) !== 0;
    } else if (c & 0x03) {
      if (c & 0x01) {
        for (const l of this.memory) l.fill(0x20);
        this.step = 1;
      }
      this.at = 0;
      this.shift = 0;
      this.glyphAt = null;
    }
  }
  /** The 16 characters a line shows; the eight a program draws itself read as "▮". */
  text(line: 0 | 1): string {
    if (!this.shown) return " ".repeat(16);
    return Array.from({ length: 16 }, (_, i) => {
      const c = this.memory[line]![(i + this.shift) % LINE]!;
      if (c < 0x10) return "▮";
      if (c === 0xdf) return "°";
      if (c === 0x7e) return "→";
      if (c === 0x7f) return "←";
      return c < 0x7e ? String.fromCharCode(c) : "·";
    }).join("");
  }
}
