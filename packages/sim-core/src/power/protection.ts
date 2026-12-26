// Línea P, P5.6: the protector of a cell (DW01A, V1.0 sheet) with its two transistors (FS8205A): it
// opens the charge path when the cell is overfull, the discharge path when it is empty or when too
// much current comes out. It measures that current as the drop in the transistors themselves.

export const DW01A = {
  overchargeV: 4.3,
  overchargeReleaseV: 4.1,
  overdischargeV: 2.4,
  overdischargeReleaseV: 3.0,
  overcurrentV: 0.15,
  shortV: 1.2,
  /** Typical delays, s. */
  overchargeS: 0.08,
  overdischargeS: 0.04,
  overcurrentS: 0.01,
  shortS: 5e-6,
} as const;
/** One transistor of the FS8205A at 4.5 V, typical, ohms; the current goes through both. */
export const FS8205A_OHMS = 0.021;

/** The current it opens at: 0.15 V over the two transistors in series. */
export const tripAmps = (ohmsEach = FS8205A_OHMS): number => DW01A.overcurrentV / (2 * ohmsEach);

export type Trip = "overcharge" | "overdischarge" | "overcurrent" | "short";
export interface ProtectorState {
  readonly charge: boolean;
  readonly discharge: boolean;
  readonly trip: Trip | null;
  /** How long the fault that is coming has lasted, s. */
  readonly pending: number;
}
export const PROTECTED: ProtectorState = { charge: true, discharge: true, trip: null, pending: 0 };

/** One step: the cell's voltage and the current coming out of it (negative: going in). */
export function protect(p: ProtectorState, cellV: number, amps: number, dtS: number, ohmsEach = FS8205A_OHMS): ProtectorState {
  if (p.trip === "overcharge") return cellV < DW01A.overchargeReleaseV || amps > 0 ? PROTECTED : p;
  // Out of an overdischarge only by charging: its voltage back up with no load is not enough.
  if (p.trip === "overdischarge") return cellV > DW01A.overdischargeReleaseV && amps < 0 ? PROTECTED : p;
  // Out of an overcurrent only when the load is taken away.
  if (p.trip) return amps <= 0 ? PROTECTED : p;
  const drop = amps * 2 * ohmsEach;
  const fault: readonly [Trip, number] | null =
    drop > DW01A.shortV
      ? ["short", DW01A.shortS]
      : drop > DW01A.overcurrentV
        ? ["overcurrent", DW01A.overcurrentS]
        : cellV > DW01A.overchargeV
          ? ["overcharge", DW01A.overchargeS]
          : cellV < DW01A.overdischargeV
            ? ["overdischarge", DW01A.overdischargeS]
            : null;
  if (!fault) return p.pending ? PROTECTED : p;
  const pending = p.pending + dtS;
  if (pending < fault[1]) return { ...p, pending };
  return { charge: fault[0] !== "overcharge", discharge: fault[0] === "overcharge", trip: fault[0], pending: 0 };
}

export interface FaultSample {
  readonly ms: number;
  readonly cellV: number;
  readonly amps: number;
  readonly outV: number;
}
export interface FaultRun {
  readonly samples: readonly FaultSample[];
  readonly trip: Trip | null;
  readonly tripMs: number | null;
}
/**
 * A fault from t = 20 ms, with the protector or without it. The cell's own voltage moves only what
 * its resistance makes it in these milliseconds; for a slow fault, the voltage is swept to be seen.
 */
export function runFault(kind: Trip, protectedBy: boolean, o: { readonly rCell?: number; readonly overAmps?: number } = {}): FaultRun {
  const rCell = o.rCell ?? 0.045;
  const total = kind === "short" ? 40 : kind === "overcurrent" ? 60 : 200;
  // A step the shortest delay fits in would be micrometric: a short is cut within one step, and says 0.005 ms.
  const dt = 0.1;
  let p = PROTECTED;
  let tripMs: number | null = null;
  const samples: FaultSample[] = [];
  for (let i = 0; i * dt <= total; i++) {
    const ms = i * dt;
    const on = ms >= 20;
    let open = 3.8;
    let wanted = 0.3;
    if (kind === "overcharge") {
      open = on ? 4.2 + Math.min(0.2, ((ms - 20) / 60) * 0.2) : 4.2;
      wanted = -0.5;
    } else if (kind === "overdischarge") {
      open = on ? 2.6 - Math.min(0.4, ((ms - 20) / 60) * 0.4) : 2.6;
    } else if (on) wanted = kind === "short" ? open / (rCell + 2 * FS8205A_OHMS + 0.01) : (o.overAmps ?? 6);
    const flows = wanted > 0 ? p.discharge : p.charge;
    const amps = flows ? wanted : 0;
    const cellV = open - amps * rCell;
    if (protectedBy) {
      const was = p.trip;
      p = protect(p, cellV, flows ? amps : wanted > 0 ? 1e-6 : -1e-6, dt / 1000);
      if (p.trip && !was && tripMs === null) tripMs = kind === "short" ? 20 + DW01A.shortS * 1000 : ms;
    }
    const passes = wanted > 0 ? p.discharge : p.charge;
    const a = passes ? wanted : 0;
    samples.push({ ms, cellV: open - a * rCell, amps: a, outV: a > 0 || passes ? Math.max(0, open - a * (rCell + 2 * FS8205A_OHMS)) : 0 });
  }
  return { samples, trip: p.trip, tripMs };
}
