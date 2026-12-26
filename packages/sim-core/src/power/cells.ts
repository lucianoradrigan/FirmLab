// Línea P, P5: one cell at a time. battery.ts is the pack as a whole, with equal cells; here each
// cell has its own capacity, charge, resistance and temperature, and the pack is their sum. The
// limits of a cell are its data sheet's; the voltage curve is battery.ts's and the heat figures are
// ILLUSTRATIVE, and the pages say so.

import { CELL, cellVolts } from "./battery.ts";

export interface CellSpec {
  readonly capacityMah: number;
  /** Internal resistance at 25 °C, ohms. */
  readonly rOhm: number;
  readonly fullV: number;
  readonly emptyV: number;
  /** The most current it takes in, A, and the most when it is cool. */
  readonly maxChargeA: number;
  readonly coolChargeA: number;
  /** Where it may be charged, °C, and below what it counts as cool. */
  readonly chargeC: readonly [min: number, max: number];
  readonly coolC: number;
  readonly cutoffA: number;
}

/** Panasonic NCR18650B, Version 13.11 R1: 3350 mAh typical, 0.5C at most, 0.25C below 10 °C, 0…45 °C, 65 mA. Its resistance is not in the sheet: illustrative. */
export const NCR18650B: CellSpec = { capacityMah: 3350, rOhm: 0.045, fullV: 4.2, emptyV: 2.5, maxChargeA: 1.625, coolChargeA: 0.8125, chargeC: [0, 45], coolC: 10, cutoffA: 0.065 };
/** Molicel INR-18650-P28A: 2800 mAh typical, 8.4 A at most (2.8 A standard), 0…60 °C, 20 mΩ, 50 mA. No reduced current when cool in its sheet. */
export const INR18650P28A: CellSpec = { capacityMah: 2800, rOhm: 0.02, fullV: 4.2, emptyV: 2.5, maxChargeA: 8.4, coolChargeA: 8.4, chargeC: [0, 60], coolC: 0, cutoffA: 0.05 };

/** Heat of a 46 g cell in still air: illustrative. */
export const CELL_HEAT = { joulesPerC: 41, cPerWatt: 12 } as const;

export interface CellState {
  /** Charge, 0…1; above 1 it is overcharged, below 0 overdischarged. */
  readonly soc: number;
  readonly tempC: number;
}

/**
 * What a cell shows with no current. Past full it goes on rising at the slope it had: that is the
 * danger. Under empty (a charge below 0: left on for weeks) it falls fast, as far as nothing.
 */
export const ocv = (soc: number): number => (soc > 1 ? CELL.full + (soc - 1) : soc < 0 ? Math.max(0, CELL.min + 10 * soc) : cellVolts(soc));

/** The charge a resting voltage corresponds to. */
export function socAt(volts: number): number {
  let lo = 0;
  let hi = 1.3;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (ocv(mid) < volts) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** A cold cell resists more: ×2.1 at 0 °C (illustrative), never below its 25 °C figure ×0.8. */
export const resistance = (spec: CellSpec, tempC: number): number => spec.rOhm * Math.max(0.8, Math.exp(0.03 * (25 - tempC)));

export interface CellStep {
  readonly cell: CellState;
  /** At its terminals, mean of the step. */
  readonly volts: number;
  readonly lossJ: number;
  readonly storedJ: number;
}

/** A cell after `dtS` seconds with `amps` going in (negative: coming out). */
export function stepCell(spec: CellSpec, s: CellState, amps: number, dtS: number, ambientC: number): CellStep {
  const soc = Math.max(-CELL.min / 10, s.soc + (amps * dtS) / 3.6 / spec.capacityMah);
  const moved = (soc - s.soc) * spec.capacityMah * 3.6;
  const mid = (ocv(s.soc) + ocv(soc)) / 2;
  const r = resistance(spec, s.tempC);
  const lossJ = amps * amps * r * dtS;
  const heat = lossJ / Math.max(dtS, 1e-9) - (s.tempC - ambientC) / CELL_HEAT.cPerWatt;
  const settle = 1 - Math.exp(-dtS / (CELL_HEAT.joulesPerC * CELL_HEAT.cPerWatt));
  return { cell: { soc, tempC: s.tempC + heat * CELL_HEAT.cPerWatt * settle }, volts: mid + amps * r, lossJ, storedJ: moved * mid };
}

/** The pack in series: what its terminals show with `amps` going in. */
export const packVolts = (cells: readonly { readonly spec: CellSpec; readonly state: CellState }[], amps: number): number =>
  cells.reduce((v, c) => v + ocv(c.state.soc) + amps * resistance(c.spec, c.state.tempC), 0);
