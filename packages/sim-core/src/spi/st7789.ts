// Etapa 27.4: the ST7789 display controller as the course's 1.9" 170×320 module carries it, for
// the emulated ESP32-S3 (esp-labs lessons 03 and the RFID track draw on it with Adafruit_ST7789).
//
// Source: Sitronix ST7789V datasheet, section 9 (system function commands: SWRESET, SLPOUT,
// INVON/INVOFF, DISPON/DISPOFF, CASET, RASET, RAMWR, MADCTL, COLMOD) and section 8.12 (the memory
// address control, figure 33): cited, not copied. The controller's frame memory is 240 columns × 320 rows;
// the 170-column panel shows columns 35…204 (the offset Adafruit_ST7789 uses for 170×320).
//
// What is modelled: the commands above with D/C, the address window, MADCTL's row/column exchange
// (MV) and mirrors (MX, MY) as they place what is written next, its RGB/BGR order (9.1.28), RGB565 (COLMOD 0x55) pixels big-endian, display on/off, inversion and
// sleep. Not modelled: 18-bit colour, vertical scrolling, partial mode, reading the memory back,
// the tearing line, the command timings (SLPOUT's 120 ms is the firmware's to wait).

import type { SpiBusDevice, SpiLines } from "./bus-device.ts";

const RAM_COLS = 240;
const RAM_ROWS = 320;
/** MADCTL D3: the panel takes the colours as blue, green, red. */
const BGR = 0x08;

export interface St7789Options {
  /** The panel's visible width and height, portrait (the 1.9" module: 170 × 320). */
  readonly width?: number;
  readonly height?: number;
  /** The first visible memory column and row. */
  readonly colOffset?: number;
  readonly rowOffset?: number;
}

/** A rectangle of the view, its pixels RGB565 row by row. */
export interface St7789Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly pixels: Uint16Array;
}

export class St7789 implements SpiBusDevice {
  readonly width: number;
  readonly height: number;
  private readonly colOffset: number;
  private readonly rowOffset: number;
  protected readonly ram = new Uint16Array(RAM_COLS * RAM_ROWS);
  private command = -1;
  private args: number[] = [];
  private col0 = 0;
  private col1 = RAM_COLS - 1;
  private row0 = 0;
  private row1 = RAM_ROWS - 1;
  private cur = { c: 0, r: 0 };
  private pending = -1;
  protected madctl = 0;
  /** What the page shows: on, sleeping, inverted. */
  on = false;
  sleeping = true;
  inverted = false;
  /** The memory rectangle written since the last `take()`, in view coordinates (landscape). */
  private dirty: { x0: number; y0: number; x1: number; y1: number } | null = null;
  private stateChanged = true;

  constructor(options: St7789Options = {}) {
    this.width = options.width ?? 170;
    this.height = options.height ?? 320;
    this.colOffset = options.colOffset ?? 35;
    this.rowOffset = options.rowOffset ?? 0;
  }

  select(): void {}

  deselect(): void {
    // A frame boundary does not end RAMWR (Adafruit raises CS between its chunks).
  }

  /** The module has no MISO (SDO) pin: it only listens. */
  readonly writeOnly = true;

  exchange(out: readonly number[], lines: SpiLines): number[] {
    for (const b of out) {
      if (lines.dc === 0) this.startCommand(b);
      else this.data(b);
    }
    return out.map(() => 0xff);
  }

  /**
   * The view is landscape: the panel turned so that what Adafruit_ST7789's rotation 1 draws (the
   * esp-labs lessons: MADCTL MY|MV, the window's rows from column 35) reads upright, x along 320.
   */
  get viewWidth(): number {
    return this.height;
  }

  get viewHeight(): number {
    return this.width;
  }

  /** The view pixel (x, y) in RGB565, after the BGR order and the inversion. */
  pixel(x: number, y: number): number {
    const raw = this.ram[this.ramIndexOfView(x, y)] ?? 0;
    const v = this.madctl & BGR ? ((raw & 0x1f) << 11) | (raw & 0x07e0) | (raw >> 11) : raw;
    return this.inverted ? ~v & 0xffff : v;
  }

  /** The part of the view that changed since the last call (null: nothing), and the state. */
  take(): { frame: St7789Frame | null; state: { on: boolean; sleeping: boolean; inverted: boolean } | null } {
    const d = this.dirty;
    this.dirty = null;
    let frame: St7789Frame | null = null;
    if (d) {
      const w = d.x1 - d.x0 + 1;
      const h = d.y1 - d.y0 + 1;
      const pixels = new Uint16Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pixels[y * w + x] = this.pixel(d.x0 + x, d.y0 + y);
      frame = { x: d.x0, y: d.y0, w, h, pixels };
    }
    const state = this.stateChanged ? { on: this.on, sleeping: this.sleeping, inverted: this.inverted } : null;
    this.stateChanged = false;
    return { frame, state };
  }

  /** The whole view (after a reset or for a new page). */
  full(): St7789Frame {
    this.dirty = { x0: 0, y0: 0, x1: this.viewWidth - 1, y1: this.viewHeight - 1 };
    this.stateChanged = true;
    const { frame } = this.take();
    return frame as St7789Frame;
  }

  private ramIndexOfView(x: number, y: number): number {
    // Landscape view (x 0…319, y 0…169) → panel column y, row height-1-x.
    const col = this.colOffset + y;
    const row = this.rowOffset + (this.height - 1 - x);
    return row * RAM_COLS + col;
  }

  private markRam(col: number, row: number): void {
    const v = col - this.colOffset;
    const r = row - this.rowOffset;
    if (v < 0 || v >= this.width || r < 0 || r >= this.height) return;
    const x = this.height - 1 - r;
    const y = v;
    const d = this.dirty;
    if (!d) this.dirty = { x0: x, y0: y, x1: x, y1: y };
    else {
      if (x < d.x0) d.x0 = x;
      if (x > d.x1) d.x1 = x;
      if (y < d.y0) d.y0 = y;
      if (y > d.y1) d.y1 = y;
    }
  }

  /** MADCTL: MV, MX and MY act on what is written from now on; the BGR order, on the whole panel. */
  private setMadctl(value: number): void {
    if ((value ^ this.madctl) & BGR) this.dirty = { x0: 0, y0: 0, x1: this.viewWidth - 1, y1: this.viewHeight - 1 };
    this.madctl = value;
  }

  private setState(update: Partial<{ on: boolean; sleeping: boolean; inverted: boolean }>): void {
    Object.assign(this, update);
    this.stateChanged = true;
    if ("inverted" in update) this.dirty = { x0: 0, y0: 0, x1: this.viewWidth - 1, y1: this.viewHeight - 1 };
  }

  private startCommand(b: number): void {
    this.command = b;
    this.args = [];
    this.pending = -1;
    switch (b) {
      case 0x01: // SWRESET
        this.setMadctl(0);
        this.setState({ on: false, sleeping: true, inverted: false });
        break;
      case 0x10:
        this.setState({ sleeping: true });
        break;
      case 0x11:
        this.setState({ sleeping: false });
        break;
      case 0x20:
        this.setState({ inverted: false });
        break;
      case 0x21:
        this.setState({ inverted: true });
        break;
      case 0x28:
        this.setState({ on: false });
        break;
      case 0x29:
        this.setState({ on: true });
        break;
      case 0x2c: // RAMWR: back to the window's start
        this.cur = { c: this.col0, r: this.row0 };
        break;
      default:
        break;
    }
  }

  private data(b: number): void {
    switch (this.command) {
      case 0x2a:
      case 0x2b: {
        this.args.push(b);
        if (this.args.length === 4) {
          const [a0 = 0, a1 = 0, a2 = 0, a3 = 0] = this.args;
          const start = (a0 << 8) | a1;
          const end = (a2 << 8) | a3;
          if (this.command === 0x2a) [this.col0, this.col1] = [start, end];
          else [this.row0, this.row1] = [start, end];
        }
        break;
      }
      case 0x36:
        this.setMadctl(b);
        break;
      case 0x2c:
        if (this.pending < 0) this.pending = b;
        else {
          this.write((this.pending << 8) | b);
          this.pending = -1;
        }
        break;
      default:
        break; // COLMOD, PORCTRL, the gamma tables…: accepted, not modelled
    }
  }

  /** One pixel at the cursor, through MADCTL (section 8.12), then the cursor moves on. */
  private write(rgb565: number): void {
    const { c, r } = this.cur;
    const mv = (this.madctl & 0x20) !== 0;
    const mx = (this.madctl & 0x40) !== 0;
    const my = (this.madctl & 0x80) !== 0;
    let col = mv ? r : c;
    let row = mv ? c : r;
    if (mx) col = RAM_COLS - 1 - col;
    if (my) row = RAM_ROWS - 1 - row;
    if (col >= 0 && col < RAM_COLS && row >= 0 && row < RAM_ROWS) {
      this.ram[row * RAM_COLS + col] = rgb565;
      this.markRam(col, row);
    }
    // The column advances first, then the row, inside the window.
    if (c < this.col1) this.cur = { c: c + 1, r };
    else this.cur = { c: this.col0, r: r < this.row1 ? r + 1 : this.row0 };
  }
}
