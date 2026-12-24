// Línea T, T2c.1: a LiPo pack of 1, 2 or 3 cells in series. Its voltage is the cells' open-circuit
// voltage, which falls with the charge, less the drop of its internal resistance: a battery that is
// nearly empty, or that gives a lot of current, moves a motor more slowly. The OCV curve and the
// resistance are ILLUSTRATIVE (the usual shape of a LiPo cell, no sheet read): the page says so.
// Full 4.2 V, nominal 3.7 V and a floor of 3.0 V per cell are the figures the plan fixes.

export interface BatterySpec {
  readonly cells: 1 | 2 | 3;
  readonly capacityMah: number;
  /** The C rating: the most current is capacity (Ah) × C. */
  readonly cRating: number;
  readonly rIntMilliohmPerCell: number;
}
export type BatteryFlag = "low" | "cutoff" | "over-current" | "short";
export interface BatteryState {
  /** Charge left, 0…1. */
  readonly soc: number;
  readonly openVolts: number;
  readonly volts: number;
  readonly amps: number;
  readonly perCell: number;
  readonly flags: readonly BatteryFlag[];
}

export const CELL = { full: 4.2, nominal: 3.7, min: 3.0, /** Chosen margin; the page lets it change. */ low: 3.3 } as const;
export const LIPO_1500: Omit<BatterySpec, "cells"> = { capacityMah: 1500, cRating: 20, rIntMilliohmPerCell: 10 };

const OCV: readonly (readonly [number, number])[] = [
  [0, 3.0],
  [0.05, 3.45],
  [0.1, 3.6],
  [0.2, 3.7],
  [0.4, 3.77],
  [0.6, 3.86],
  [0.8, 4.02],
  [0.9, 4.1],
  [1, 4.2],
];

/** One cell's open-circuit voltage at a charge (illustrative curve). */
export function cellVolts(soc: number): number {
  const x = Math.max(0, Math.min(1, soc));
  for (let i = 1; i < OCV.length; i++) {
    const [x1, y1] = OCV[i]!;
    const [x0, y0] = OCV[i - 1]!;
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return CELL.full;
}

export const maxAmps = (s: BatterySpec): number => (s.capacityMah / 1000) * s.cRating;
/** How long it lasts at a steady current, minutes. */
export const runMinutes = (s: BatterySpec, amps: number): number => (amps > 0 ? (s.capacityMah / 1000 / amps) * 60 : Number.POSITIVE_INFINITY);

export const freshBattery = (spec: BatterySpec, soc = 1): BatteryState => at(soc, 0, spec);

function at(soc: number, amps: number, spec: BatterySpec): BatteryState {
  const openVolts = spec.cells * cellVolts(soc);
  const r = (spec.cells * spec.rIntMilliohmPerCell) / 1000;
  const shorted = amps * r >= openVolts / 2;
  const volts = Math.max(0, openVolts - amps * r);
  const perCell = volts / spec.cells;
  const flags: BatteryFlag[] = [];
  if (shorted) flags.push("short");
  if (amps > maxAmps(spec)) flags.push("over-current");
  if (soc <= 0 || perCell <= CELL.min) flags.push("cutoff");
  else if (perCell <= CELL.low) flags.push("low");
  return { soc, openVolts, volts, amps, perCell, flags };
}

/** The pack after giving `amps` for `dtMs`. */
export function stepBattery(s: BatteryState, amps: number, dtMs: number, spec: BatterySpec): BatteryState {
  const drawn = Math.max(0, amps);
  const soc = Math.max(0, s.soc - (drawn * dtMs) / 3_600_000 / (spec.capacityMah / 1000));
  return at(soc, drawn, spec);
}

// ---- T2c.2: does a source suit a load? ----------------------------------------------------------

/** A source from nearly empty to full. A regulator's three figures are the same. */
export interface SourceRange {
  readonly min: number;
  readonly nominal: number;
  readonly max: number;
}
/** The volts a load takes. `forbidden`: never from a source of its own (a board's 5V, 3V3 or a pin). */
export interface LoadRange {
  readonly min: number;
  readonly max: number;
  readonly forbidden?: boolean;
}
export type FitLevel = "ok" | "tight" | "warn" | "no";
export interface SourceFit {
  readonly level: FitLevel;
  readonly why: "" | "forbidden" | "too-low" | "too-high" | "low-when-empty" | "high-when-full" | "little-margin";
}

/** A margin above the full source smaller than this share of the load's limit is worth saying. */
const MARGIN = 0.1;

export const packRange = (cells: number): SourceRange => ({ min: cells * CELL.min, nominal: cells * CELL.nominal, max: cells * CELL.full });

/**
 * Checked with the source full and nearly empty, not only at its nominal voltage: outside the load's
 * range at nominal it does not suit it; outside only at one end, it does with care.
 */
export function sourceFit(s: SourceRange, load: LoadRange): SourceFit {
  const eps = 1e-9;
  if (load.forbidden) return { level: "no", why: "forbidden" };
  if (s.nominal < load.min - eps) return { level: "no", why: "too-low" };
  if (s.nominal > load.max + eps) return { level: "no", why: "too-high" };
  if (s.max > load.max + eps) return { level: "warn", why: "high-when-full" };
  if (s.min < load.min - eps) return { level: "warn", why: "low-when-empty" };
  if (s.max > load.max * (1 - MARGIN)) return { level: "tight", why: "little-margin" };
  return { level: "ok", why: "" };
}

/** The duty that keeps a motor at its rated volts from a full source above them, 0…1. */
export const dutyLimit = (motorVolts: number, sourceMax: number): number => Math.min(1, motorVolts / sourceMax);

/**
 * The fuse for a circuit: above the running current with room for the start, and never above what the
 * source can give. Null: no size does both.
 */
const FUSES = [0.5, 1, 2, 3, 5, 7.5, 10, 15, 20, 25, 30] as const;
export function fuseFor(amps: number, sourceMaxAmps: number): number | null {
  return FUSES.find((f) => f >= amps * 1.25 && f <= sourceMaxAmps) ?? null;
}
