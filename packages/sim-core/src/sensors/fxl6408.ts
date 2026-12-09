import { RegisterDevice } from "./i2c.ts";

// Etapa 16.3: the FXL6408 8-bit I/O expander (onsemi FXL6408/D, "Register Map"): Device ID &
// Ctrl 0x01 reads 0xA2 (manufacturer 101, firmware 000, RST_INT 1), bit 0 SW_RST puts every
// register back to its default; I/O Direction 0x03 (1 = output), Output State 0x05, Output High-Z
// 0x07 (reset 0xFF), Pull Enable 0x0B (reset 0xFF), Pull-Down/Pull-Up 0x0D (reset 0x00, pull-
// down), Input Status 0x0F. A pin's level is its output when it drives, else what is wired to it,
// else its pull.

export class Fxl6408 extends RegisterDevice {
  static readonly DEVICE_ID = 0x01;
  static readonly DIRECTION = 0x03;
  static readonly OUTPUT = 0x05;
  static readonly HIGH_Z = 0x07;
  static readonly PULL_ENABLE = 0x0b;
  static readonly PULL_SELECT = 0x0d;
  static readonly INPUT = 0x0f;
  /** What the outside drives on each pin (undefined: nothing, the pull decides). */
  private external: (0 | 1 | undefined)[] = Array(8).fill(undefined);
  /** Every change of the driven pins, for a chip select's timeline: [pins, levels]. */
  readonly history: [number, number][] = [];
  private shown: [number, number] = [0, 0];

  constructor(address: 0x43 | 0x44 = 0x44) {
    super(address);
    this.reset();
  }

  private reset(): void {
    for (let r = 0; r < 256; r++) this.poke(r, 0);
    this.poke(Fxl6408.DEVICE_ID, 0xa2);
    this.poke(Fxl6408.HIGH_Z, 0xff);
    this.poke(Fxl6408.PULL_ENABLE, 0xff);
    this.shown = [0, 0];
    this.refresh();
  }

  /** Drives a pin from outside (a button): 0, 1, or undefined to let it float. */
  setInput(pin: number, level: 0 | 1 | undefined): void {
    this.external[pin] = level;
    this.refresh();
  }

  /** The pins the chip drives (bit set: output and not high-Z). */
  driven(): number {
    return this.peek(Fxl6408.DIRECTION) & ~this.peek(Fxl6408.HIGH_Z) & 0xff;
  }

  /** The level on each pin, as the Input Status register reads it. */
  levels(): number {
    return this.peek(Fxl6408.INPUT);
  }

  protected override onWrite(reg: number, value: number): void {
    if (reg === Fxl6408.DEVICE_ID) {
      if (value & 0x01) this.reset();
      else this.poke(Fxl6408.DEVICE_ID, 0xa0 | (this.peek(Fxl6408.DEVICE_ID) & 0x02));
      return;
    }
    if (reg === Fxl6408.INPUT) return; // read-only
    this.refresh();
    const now: [number, number] = [this.driven(), this.peek(Fxl6408.OUTPUT) & this.driven()];
    if (now[0] !== this.shown[0] || now[1] !== this.shown[1]) this.history.push(now);
    this.shown = now;
  }

  private refresh(): void {
    const driven = this.driven();
    const out = this.peek(Fxl6408.OUTPUT);
    const pullOn = this.peek(Fxl6408.PULL_ENABLE);
    const pullUp = this.peek(Fxl6408.PULL_SELECT);
    let levels = 0;
    for (let pin = 0; pin < 8; pin++) {
      const bit = 1 << pin;
      const ext = this.external[pin];
      const level = driven & bit ? (out & bit ? 1 : 0) : ext !== undefined ? ext : pullOn & bit ? (pullUp & bit ? 1 : 0) : 0;
      if (level) levels |= bit;
    }
    this.poke(Fxl6408.INPUT, levels);
  }
}
