// Línea P, P5.5: cells in series share one current, so each fills at its own pace. Watching only the
// pack's voltage, the sum can be right with one cell past full. A balancer drains the fuller cells:
// slowly through a resistor, or up to 400 mA through the BQ25887's own transistors.

import { type CellSpec, type CellState, ocv, resistance, stepCell } from "./cells.ts";

export const bleedAmps = (volts: number, ohms: number): number => volts / ohms;
export const bleedWatts = (volts: number, ohms: number): number => (volts * volts) / ohms;
/** Minutes to take `mah` off a cell at `amps`. */
export const balanceMinutes = (mah: number, amps: number): number => (mah / 1000 / amps) * 60;

export interface Balancer {
  readonly ohms: number;
  /** Drains a cell above `fromV` that is `deltaV` over the lowest. */
  readonly fromV: number;
  readonly deltaV: number;
}
export interface PackOptions {
  readonly cells: readonly { readonly spec: CellSpec; readonly start: CellState }[];
  readonly fastA: number;
  readonly termA: number;
  /** What the charger looks at: only the whole pack, or every cell. */
  readonly watch: "pack" | "cells";
  readonly balance: Balancer | null;
  readonly ambientC?: number;
  readonly maxS?: number;
}
export interface PackSample {
  readonly s: number;
  readonly volts: number;
  readonly amps: number;
  readonly cells: readonly { readonly volts: number; readonly soc: number; readonly tempC: number; readonly bleeding: boolean }[];
}
export interface PackRun {
  readonly samples: readonly PackSample[];
  readonly maxCellV: number;
  /** Highest minus lowest cell at rest, V, at the end. */
  readonly spreadV: number;
  readonly doneS: number | null;
  readonly bledJ: number;
}

export function runPack(o: PackOptions): PackRun {
  const dt = 5;
  const end = o.maxS ?? 8 * 3600;
  const air = o.ambientC ?? 25;
  const every = Math.max(1, Math.round(end / dt / 400));
  const n = o.cells.length;
  let cells = o.cells.map((c) => c.start);
  const on = cells.map(() => false);
  const samples: PackSample[] = [];
  let maxCellV = 0;
  let doneS: number | null = null;
  let bledJ = 0;
  for (let i = 0; i * dt <= end; i++) {
    const open = cells.map((c) => ocv(c.soc));
    const r = cells.map((c, k) => resistance(o.cells[k]!.spec, c.tempC));
    const lowest = Math.min(...open);
    const bleed = open.map((v, k) => {
      const b = o.balance;
      if (!b) return 0;
      // Once on, until it is level: a tenth of the threshold.
      on[k] = v >= b.fromV && v - lowest > (on[k] ? b.deltaV / 10 : b.deltaV);
      return on[k] ? bleedAmps(v, b.ohms) : 0;
    });
    let amps = 0;
    if (doneS === null) {
      const limit =
        o.watch === "pack"
          ? (n * 4.2 - open.reduce((a, v, k) => a + v - bleed[k]! * r[k]!, 0)) / r.reduce((a, v) => a + v, 0)
          : Math.min(...open.map((v, k) => (4.2 - v) / r[k]! + bleed[k]!));
      amps = Math.max(0, Math.min(o.fastA, limit));
      const level = !on.some(Boolean);
      if (amps < o.fastA && amps <= o.termA && (level || o.watch === "pack")) {
        doneS = i * dt;
        amps = 0;
      }
    }
    const volts = open.map((v, k) => v + (amps - bleed[k]!) * r[k]!);
    if (i % every === 0) samples.push({ s: i * dt, volts: volts.reduce((a, v) => a + v, 0), amps, cells: cells.map((c, k) => ({ volts: volts[k]!, soc: c.soc, tempC: c.tempC, bleeding: on[k]! })) });
    maxCellV = Math.max(maxCellV, ...volts);
    bledJ += bleed.reduce((a, b, k) => a + b * open[k]! * dt, 0);
    cells = cells.map((c, k) => stepCell(o.cells[k]!.spec, c, amps - bleed[k]!, dt, air).cell);
  }
  const last = cells.map((c) => ocv(c.soc));
  return { samples, maxCellV, spreadV: Math.max(...last) - Math.min(...last), doneS, bledJ };
}
