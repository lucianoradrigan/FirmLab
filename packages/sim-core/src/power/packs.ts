// Línea P, P5.5: cells in series share one current, so each fills at its own pace. Watching only the
// pack's voltage, the sum can be right with one cell past full. A balancer drains the fuller cells:
// slowly through a resistor, or up to 400 mA through the BQ25887's own transistors.

import { type CellSpec, type CellState, ocv, resistance, stepCell } from "./cells.ts";

export const bleedAmps = (volts: number, ohms: number): number => volts / ohms;
export const bleedWatts = (volts: number, ohms: number): number => (volts * volts) / ohms;
/** Minutes to take `mah` off a cell at `amps`. */
export const balanceMinutes = (mah: number, amps: number): number => (mah / 1000 / amps) * 60;

/** HYCON's HY2213-BB3A: connects its resistor at 4.200 V and lets go at 4.190 V (table 1, p. 6). */
export const HY2213 = { onV: 4.2, offV: 4.19 } as const;

export interface Balancer {
  readonly ohms: number;
  /** Drains a cell above `fromV` that is `deltaV` over the lowest. */
  readonly fromV: number;
  readonly deltaV: number;
  /** How close they are when it stops; a tenth of `deltaV` if not given. */
  readonly endV?: number;
  /** One chip for each cell, that compares it with nothing (HY2213): drains from `fromV` at its terminals down to this. */
  readonly aloneToV?: number;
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

/** A pack in series as it charges: its cells, which ones drain, and whether the charger has finished. */
export interface PackState {
  readonly cells: readonly CellState[];
  readonly bleeding: readonly boolean[];
  readonly done: boolean;
  /** At the cells' terminals in the last step. */
  readonly volts?: readonly number[];
}
export type PackStepOptions = Pick<PackOptions, "fastA" | "termA" | "watch" | "balance"> & {
  readonly specs: readonly CellSpec[];
  readonly ambientC: number;
  /** What each cell's charger stops at; 4.2 V if not given. */
  readonly fullV?: number;
};
export interface PackStep {
  readonly state: PackState;
  readonly volts: readonly number[];
  readonly amps: number;
  readonly bleed: readonly number[];
}
export const startPack = (cells: readonly CellState[]): PackState => ({ cells, bleeding: cells.map(() => false), done: false });

export function packStep(o: PackStepOptions, was: PackState, dt: number): PackStep {
  const full = o.fullV ?? 4.2;
  const open = was.cells.map((c) => ocv(c.soc));
  const r = was.cells.map((c, k) => resistance(o.specs[k]!, c.tempC));
  const lowest = Math.min(...open);
  const b = o.balance;
  // Once on, until it is level: a tenth of the threshold, or what the balancer says.
  const alone = b?.aloneToV;
  const bleeding = open.map((v, k) => b !== null && (alone !== undefined ? (was.volts?.[k] ?? v) >= (was.bleeding[k] ? alone : b.fromV) - 1e-9 : v >= b.fromV && v - lowest > (was.bleeding[k] ? (b.endV ?? b.deltaV / 10) : b.deltaV)));
  const bleed = open.map((v, k) => (b && bleeding[k] ? bleedAmps(v, b.ohms) : 0));
  let { done } = was;
  let amps = 0;
  if (!done) {
    const limit =
      o.watch === "pack"
        ? (open.length * full - open.reduce((a, v, k) => a + v - bleed[k]! * r[k]!, 0)) / r.reduce((a, v) => a + v, 0)
        : Math.min(...open.map((v, k) => (full - v) / r[k]! + bleed[k]!));
    amps = Math.max(0, Math.min(o.fastA, limit));
    if (amps < o.fastA && amps <= o.termA && (!bleeding.some(Boolean) || o.watch === "pack" || alone !== undefined)) {
      done = true;
      amps = 0;
    }
  }
  const volts = open.map((v, k) => v + (amps - bleed[k]!) * r[k]!);
  return {
    state: { cells: was.cells.map((c, k) => stepCell(o.specs[k]!, c, amps - bleed[k]!, dt, o.ambientC).cell), bleeding, done, volts },
    volts,
    amps,
    bleed,
  };
}

export function runPack(o: PackOptions): PackRun {
  const dt = 5;
  const end = o.maxS ?? 8 * 3600;
  const every = Math.max(1, Math.round(end / dt / 400));
  const step: PackStepOptions = { ...o, specs: o.cells.map((c) => c.spec), ambientC: o.ambientC ?? 25 };
  let state = startPack(o.cells.map((c) => c.start));
  const samples: PackSample[] = [];
  let maxCellV = 0;
  let doneS: number | null = null;
  let bledJ = 0;
  for (let i = 0; i * dt <= end; i++) {
    const { cells } = state;
    const n = packStep(step, state, dt);
    if (n.state.done) doneS ??= i * dt;
    if (i % every === 0) samples.push({ s: i * dt, volts: n.volts.reduce((a, v) => a + v, 0), amps: n.amps, cells: cells.map((c, k) => ({ volts: n.volts[k]!, soc: c.soc, tempC: c.tempC, bleeding: n.state.bleeding[k]! })) });
    maxCellV = Math.max(maxCellV, ...n.volts);
    bledJ += n.bleed.reduce((a, amps, k) => a + amps * ocv(cells[k]!.soc) * dt, 0);
    state = n.state;
  }
  const last = state.cells.map((c) => ocv(c.soc));
  return { samples, maxCellV, spreadV: Math.max(...last) - Math.min(...last), doneS, bledJ };
}
