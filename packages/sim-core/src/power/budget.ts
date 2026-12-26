// Línea P, P5.8: from what the equipment takes to the cell, the regulator and the hours. A linear
// regulator takes from the cell the same current it gives, and stops when the cell is not above its
// output plus its own drop; a switching one takes the power, plus its losses, down to the cell's end.

import { fuseFor } from "./battery.ts";
import { type CellSpec, ocv, socAt } from "./cells.ts";

export interface Regulator {
  readonly kind: "linear" | "buck-boost";
  readonly outV: number;
  /** Drop at 600 mA and quiescent current; a linear one's drop follows the current. */
  readonly dropV: number;
  readonly quiescentA: number;
  readonly efficiency: number;
  readonly maxA: number;
}
/** AP2112K-3.3: 250 mV at 600 mA, 55 µA. */
export const AP2112K: Regulator = { kind: "linear", outV: 3.3, dropV: 0.25, quiescentA: 55e-6, efficiency: 1, maxA: 0.6 };
/** TPS63020 at 3.3 V: 1.8 to 5.5 V in, 25 µA, 2 A above 2.5 V; its efficiency here is illustrative (its figures go from 80 to 96 %). */
export const TPS63020: Regulator = { kind: "buck-boost", outV: 3.3, dropV: 0, quiescentA: 25e-6, efficiency: 0.9, maxA: 2 };

export interface Runtime {
  readonly hours: number;
  /** Share of the cell's charge it can use, 0…1. */
  readonly usable: number;
  /** Where it stops, V. */
  readonly stopV: number;
  readonly batteryA: number;
}
/** How long a full cell feeds `avgA` at the regulator's output, with peaks of `peakA`. `endV`: where the firmware stops, never under the cell's own end. */
export function runtime(cell: CellSpec, reg: Regulator, avgA: number, peakA: number, endV = 3.0): Runtime {
  const needs = reg.kind === "linear" ? reg.outV + (reg.dropV * peakA) / 0.6 : 1.8;
  // The peak also drops the cell's own voltage.
  const stopV = Math.max(endV, cell.emptyV, needs + (reg.kind === "linear" ? peakA * cell.rOhm : 0));
  const usable = Math.max(0, 1 - socAt(stopV));
  // Walked in slices: a switching regulator takes more current as the cell goes down.
  let hours = 0;
  let amps = 0;
  const n = 200;
  for (let i = 0; i < n; i++) {
    const v = ocv(1 - (usable * (i + 0.5)) / n);
    const a = (reg.kind === "linear" ? avgA : (avgA * reg.outV) / (v * reg.efficiency)) + reg.quiescentA;
    amps += a / n;
    hours += (cell.capacityMah / 1000) * (usable / n) / a;
  }
  return { hours, usable, stopV, batteryA: amps };
}
/** The fuse for the cell's side: over the peak, under what the wiring and the cell bear. */
export const cellFuse = (peakA: number, reg: Regulator, sourceMaxA: number): number | null =>
  fuseFor(reg.kind === "linear" ? peakA : (peakA * reg.outV) / (3.0 * reg.efficiency), sourceMaxA);
