// Línea P, P2.4: the SSD1306 OLED controller (Solomon Systech, rev. 1.1): 128 × 64 dots, a memory of 8
// pages of 128 bytes with the least significant bit on top (8.7), written over I²C. After the address
// comes a control byte (8.1.5.2): Co (bit 7) says one byte follows and then another control byte; D/C#
// (bit 6) whether what follows is a command or memory. Commands and their arguments: table 9-1.
// Addressing (10.1.3): horizontal, vertical, or by page, the one it resets to.
import type { I2cDevice } from "./i2c.ts";

export const OLED_W = 128;
export const OLED_H = 64;
const PAGES = OLED_H / 8;

/** How many argument bytes each command takes (table 9-1); the ones not here take none. */
const ARGS: Readonly<Record<number, number>> = { 0x20: 1, 0x21: 2, 0x22: 2, 0x26: 6, 0x27: 6, 0x29: 5, 0x2a: 5, 0x81: 1, 0x8d: 1, 0xa3: 2, 0xa8: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1 };

export class Ssd1306 implements I2cDevice {
  readonly address: number;
  readonly memory = new Uint8Array(OLED_W * PAGES);
  on = false;
  /** The charge pump that makes the panel's 7.5 V (application note, 0x8D 0x14): off, the panel stays dark. */
  pump = false;
  contrast = 0x7f;
  private inverse = false;
  private all = false;
  private mode = 2;
  private col = 0;
  private page = 0;
  private cols: [number, number] = [0, OLED_W - 1];
  private pages: [number, number] = [0, PAGES - 1];
  private mirrored = false;
  private flipped = false;
  private startLine = 0;
  private stage: "control" | "one" | "stream" = "control";
  private data = false;
  private command: number[] = [];
  /** Bytes of memory written since it was powered, to tell a drawing from a blank screen. */
  written = 0;
  constructor(address = 0x3c) {
    this.address = address;
  }
  begin(write: boolean): boolean {
    if (write) this.stage = "control";
    return true;
  }
  end(): void {
    this.stage = "control";
  }
  /** The status byte: bit 6 is 1 with the display off (8.1.5). */
  read(): number {
    return this.on ? 0x03 : 0x43;
  }
  write(byte: number): void {
    if (this.stage === "control") {
      this.data = (byte & 0x40) !== 0;
      this.stage = byte & 0x80 ? "one" : "stream";
      return;
    }
    if (this.data) this.store(byte);
    else this.take(byte);
    if (this.stage === "one") this.stage = "control";
  }

  private store(byte: number): void {
    this.memory[this.page * OLED_W + this.col] = byte;
    this.written++;
    if (this.mode === 2) {
      // by page: the column goes round, the page stays
      this.col = (this.col + 1) % OLED_W;
      return;
    }
    const nextCol = () => {
      this.col = this.col >= this.cols[1] ? this.cols[0] : this.col + 1;
      return this.col === this.cols[0];
    };
    const nextPage = () => {
      this.page = this.page >= this.pages[1] ? this.pages[0] : this.page + 1;
      return this.page === this.pages[0];
    };
    if (this.mode === 0) nextCol() && nextPage();
    else nextPage() && nextCol();
  }

  private take(byte: number): void {
    this.command.push(byte);
    const [c = 0, a = 0, b = 0] = this.command;
    if (this.command.length <= (ARGS[c] ?? 0)) return;
    this.command = [];
    if (c <= 0x0f) this.col = (this.col & 0x70) | c;
    else if (c <= 0x1f) this.col = (this.col & 0x0f) | ((c & 0x07) << 4);
    else if (c === 0x20) this.mode = a & 3;
    else if (c === 0x21) {
      this.cols = [a & 0x7f, b & 0x7f];
      this.col = this.cols[0];
    } else if (c === 0x22) {
      this.pages = [a & 7, b & 7];
      this.page = this.pages[0];
    } else if (c >= 0x40 && c <= 0x7f) this.startLine = c & 0x3f;
    else if (c === 0x81) this.contrast = a;
    else if (c === 0x8d) this.pump = (a & 0x04) !== 0;
    else if (c === 0xa0 || c === 0xa1) this.mirrored = c === 0xa1;
    else if (c === 0xa4 || c === 0xa5) this.all = c === 0xa5;
    else if (c === 0xa6 || c === 0xa7) this.inverse = c === 0xa7;
    else if (c === 0xae || c === 0xaf) this.on = c === 0xaf;
    else if (c >= 0xb0 && c <= 0xb7) this.page = c & 7;
    else if (c === 0xc0 || c === 0xc8) this.flipped = c === 0xc8;
  }

  get lit(): boolean {
    return this.on && this.pump;
  }

  /**
   * What the panel shows, one bit per dot, rows from the top, 16 bytes a row, the leftmost dot in bit 7.
   * The usual module is built with SEG0 on its right: a program sets A1 and C8 to see it upright.
   */
  picture(): Uint8Array {
    const out = new Uint8Array((OLED_W / 8) * OLED_H);
    if (!this.lit) return out;
    for (let y = 0; y < OLED_H; y++) {
      const row = ((this.flipped ? y : OLED_H - 1 - y) + this.startLine) % OLED_H;
      for (let x = 0; x < OLED_W; x++) {
        const col = this.mirrored ? x : OLED_W - 1 - x;
        const dot = this.all || ((this.memory[(row >> 3) * OLED_W + col]! >> (row & 7)) & 1) === 1;
        if (dot !== this.inverse) out[y * 16 + (x >> 3)]! |= 0x80 >> (x & 7);
      }
    }
    return out;
  }
}
