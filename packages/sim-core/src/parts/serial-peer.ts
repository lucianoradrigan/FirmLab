// Línea P, P3: a part that talks 8N1 on two pins, bit by bit in the engine's time: what it hears on
// `from` (the board's TX) and what it says on `to` (the board's RX).
import { EIGHT_N_ONE, frameLevels } from "../serial/uart-line.ts";
import type { PinIo } from "./devices.ts";

export class SerialPeer {
  private readonly bit: number;
  private readonly io: PinIo;
  private readonly to: string;
  private busy = false;
  private freeAt = 0;

  constructor(io: PinIo, baud: number, to: string, from?: string, heard?: (byte: number, framed: boolean) => void) {
    this.io = io;
    this.to = to;
    this.bit = io.hz / baud;
    io.drive(to, 1);
    if (!from || !heard) return;
    io.watch(from, (level) => {
      if (level !== 0 || this.busy) return;
      this.busy = true;
      const start = io.now();
      let value = 0;
      for (let i = 1; i <= 9; i++)
        io.at(start + Math.round((i + 0.5) * this.bit), () => {
          const high = io.level(from) !== 0;
          if (i <= 8) value |= (high ? 1 : 0) << (i - 1);
          else {
            this.busy = false;
            heard(value, high);
          }
        });
    });
  }
  /** Sends these bytes after the ones that are still going out; `allowed` may drop a bit (nobody drives the line). */
  say(bytes: readonly number[], allowed: () => boolean = () => true): void {
    const start = Math.max(this.io.now() + this.bit, this.freeAt);
    bytes.forEach((b, n) =>
      frameLevels(b, EIGHT_N_ONE(1)).forEach((level, k) => this.io.at(Math.round(start + (n * 10 + k) * this.bit), () => this.io.drive(this.to, allowed() ? level : 1))),
    );
    this.freeAt = start + bytes.length * 10 * this.bit;
  }
}
