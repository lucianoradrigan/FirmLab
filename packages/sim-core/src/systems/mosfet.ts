// Línea T, T2c.7: a load switched by a MOSFET in the low side. A coil (a solenoid, a small pump's
// motor) keeps its current when the transistor opens: through the flyback diode it dies away in L/R;
// without it the drain rises until something breaks, and here that is the MOSFET's own avalanche at
// its 55 V (IRFZ44N, Infineon IR, V(BR)DSS). Gate: that MOSFET's threshold is 2 to 4 V and its
// on-resistance is given at 10 V only, so 3.3 V does not turn it fully on: a "logic-level" one is
// needed. The loads' ohms and henries are ILLUSTRATIVE.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { follow, Level, stamp } from "./plant.ts";

export interface CoilLoad {
  readonly ohms: number;
  readonly henry: number;
  readonly volts: number;
}
export const LOADS = {
  solenoid: { ohms: 24, henry: 0.05, volts: 12 },
  pump: { ohms: 12, henry: 0.004, volts: 6 },
  heater: { ohms: 6, henry: 0, volts: 12 },
} as const satisfies Record<string, CoilLoad>;
export type LoadKind = keyof typeof LOADS;
export const LOAD_KINDS = Object.keys(LOADS) as LoadKind[];

export const BREAKDOWN_V = 55;
export const DIODE_V = 0.7;
/** The gate the ordinary MOSFET needs to be fully on (its on-resistance is specified there). */
export const GATE_FULL_V = 10;
const THRESHOLD_MAX_V = 4;

/** Whether the board's level turns the MOSFET on for sure. */
export const gateTurnsOn = (gateVolts: number, logicLevel: boolean): boolean => logicLevel || gateVolts > THRESHOLD_MAX_V;

/** The coil's current `dt` seconds later, with the transistor closed or open (through the diode). */
export function coilCurrent(i0: number, on: boolean, dt: number, l: CoilLoad): number {
  if (l.henry === 0) return on ? l.volts / l.ohms : 0;
  const end = on ? l.volts / l.ohms : -DIODE_V / l.ohms;
  return Math.max(0, end + (i0 - end) * Math.exp((-dt * l.ohms) / l.henry));
}

export interface OpenEvent {
  /** Drain voltage at the moment it opens. */
  readonly peakVolts: number;
  /** Energy the MOSFET has to swallow, mJ: with the diode, none. */
  readonly energyMj: number;
  readonly harm: boolean;
}
/** Opening the transistor with a current flowing. */
export function openCoil(amps: number, l: CoilLoad, diode: boolean): OpenEvent {
  if (l.henry === 0 || amps < 0.001) return { peakVolts: l.volts, energyMj: 0, harm: false };
  if (diode) return { peakVolts: l.volts + DIODE_V, energyMj: 0, harm: false };
  // the stored ½·L·I², and what the supply adds while the current falls against BREAKDOWN − supply
  return { peakVolts: BREAKDOWN_V, energyMj: 0.5 * l.henry * amps * amps * (BREAKDOWN_V / (BREAKDOWN_V - l.volts)) * 1000, harm: true };
}

export function mosfetLoad(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  if (!pins["GATE"]) return null;
  let kind: LoadKind = LOAD_KINDS[options["load"] ?? 0] ?? "solenoid";
  let diode = (options["diode"] ?? 1) !== 0;
  let logicLevel = (options["logicLevel"] ?? 1) !== 0;
  const gateVolts = options["gateVolts"] ?? 5;
  let amps = 0;
  let spikes = 0;
  // the worst since the circuit last changed
  const calm: OpenEvent = { peakVolts: 0, energyMj: 0, harm: false };
  let worst = calm;
  let was = false;
  const conducts = () => gate.high && gateTurnsOn(gateVolts, logicLevel);
  const gate = new Level(io, pins["GATE"], () => plant.sync());
  const plant = follow(io, 500, (dt) => {
    const on = conducts();
    const load = LOADS[kind];
    if (was && !on && amps > 0) {
      const now = openCoil(amps, load, diode);
      if (now.peakVolts > worst.peakVolts || now.energyMj > worst.energyMj) worst = now;
      if (now.harm) {
        spikes++;
        amps = 0;
      }
    }
    was = on;
    amps = coilCurrent(amps, on, dt, load);
  });
  let told = "";
  return {
    input(v) {
      plant.sync();
      const [wasKind, hadDiode] = [kind, diode];
      if (typeof v["load"] === "number") kind = LOAD_KINDS[v["load"]] ?? kind;
      if (typeof v["diode"] === "number") diode = v["diode"] !== 0;
      if (kind !== wasKind || diode !== hadDiode) {
        worst = calm;
        spikes = 0;
      }
      if (typeof v["logicLevel"] === "number") logicLevel = v["logicLevel"] !== 0;
    },
    poll(): DeviceState | null {
      plant.sync();
      const load = LOADS[kind];
      const out = { t: stamp(io),
        load: kind,
        ma: Math.round(amps * 1000),
        // a solenoid pulls its plunger at about half of its final current (illustrative)
        pulled: amps > (0.5 * load.volts) / load.ohms,
        weakGate: gate.high && !gateTurnsOn(gateVolts, logicLevel),
        peakVolts: Math.round(worst.peakVolts * 10) / 10,
        energyMj: Math.round(worst.energyMj * 100) / 100,
        spikes,
        diode,
      };
      const key = JSON.stringify(out);
      if (key === told) return null;
      told = key;
      return out;
    },
  };
}
