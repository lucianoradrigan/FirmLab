// Línea P, P3: the ILI9341 of the usual 2.4 to 2.8" modules. Its basic commands and its 240 × 320 memory
// are the ST7789's (Ilitek ILI9341 V1.11, 8.2: SLPOUT, DISPON, CASET, PASET, RAMWR, MADCTL, COLMOD), so
// it is that model with its own panel: the whole memory shows, the colours are wired blue first (that is
// why every driver sets MADCTL's BGR bit), and the module is looked at upright, with its pins above.
import { St7789 } from "./st7789.ts";

const BGR = 0x08;
const swap = (v: number): number => ((v & 0x1f) << 11) | (v & 0x07e0) | (v >> 11);

export class Ili9341 extends St7789 {
  constructor() {
    super({ width: 240, height: 320, colOffset: 0 });
  }
  /** The pixel (x, y) of the upright panel, in RGB565 as it is seen: its columns run from the right. */
  upright(x: number, y: number): number {
    const v = this.ram[y * 240 + (239 - x)] ?? 0;
    const seen = this.madctl & BGR ? v : swap(v);
    return this.inverted ? ~seen & 0xffff : seen;
  }
  /** Every other pixel of every other row, four hexadecimal digits each: 120 × 160. */
  picture(): string {
    let out = "";
    for (let y = 0; y < 320; y += 2) for (let x = 0; x < 240; x += 2) out += this.upright(x, y).toString(16).padStart(4, "0");
    return out;
  }
}
