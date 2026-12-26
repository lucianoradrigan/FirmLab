// Línea P, P3: the MAX7219 of an 8 × 8 matrix module (Maxim, pages 5 to 8). The last 16 bits before
// LOAD goes up count: a register (D11 to D8) and its value. It wakes up in shutdown, with the scan of one
// digit and its registers empty; the display test lights everything whatever the rest says.
import type { SpiBusDevice } from "./bus-device.ts";

export class Max7219 implements SpiBusDevice {
  readonly rows = new Uint8Array(8);
  decode = 0;
  intensity = 0;
  scan = 0;
  awake = false;
  test = false;
  /** Frames that did not have 16 bits: what is latched then is not what one meant. */
  odd = 0;
  readonly writeOnly = true;
  private last: number[] = [];
  private count = 0;

  select(): void {
    this.count = 0;
  }
  exchange(out: readonly number[]): number[] {
    this.count += out.length;
    this.last = [...this.last, ...out].slice(-2);
    return out.map(() => 0xff);
  }
  deselect(): void {
    if (this.count === 0) return;
    if (this.count % 2) this.odd++;
    const [reg = 0, v = 0] = this.last;
    const at = reg & 0x0f;
    if (at >= 1 && at <= 8) this.rows[at - 1] = v;
    else if (at === 9) this.decode = v;
    else if (at === 0x0a) this.intensity = v & 0x0f;
    else if (at === 0x0b) this.scan = v & 0x07;
    else if (at === 0x0c) this.awake = (v & 1) === 1;
    else if (at === 0x0f) this.test = (v & 1) === 1;
  }
  /** Table 5: what each value lights with the code B decoder on, D6 to D0 as A to G. */
  private static readonly CODE_B = [0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b, 0x01, 0x4f, 0x37, 0x0e, 0x67, 0x00];
  /** The rows as they light, the leftmost dot in the top bit. */
  lit(): number[] {
    if (this.test) return new Array<number>(8).fill(0xff);
    return Array.from(this.rows, (v, i) => (!this.awake || i > this.scan ? 0 : (this.decode >> i) & 1 ? (v & 0x80) | Max7219.CODE_B[v & 0x0f]! : v));
  }
}
