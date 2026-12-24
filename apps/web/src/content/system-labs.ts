import type { DeviceModel } from "@firmlab/sim-core/parts";
import { dutyLimit, fuseFor, type LoadRange, maxAmps, LIPO_1500, packRange, type SourceFit, sourceFit } from "@firmlab/sim-core/systems";

// Línea T, T2c and T2d: the systems labs SYS-01…, each around one plant of packages/sim-core/src/
// systems that runs next to the emulated Uno. This file says how the page shows each: the device
// and its pins, the controls the reader moves, the numbers and the chart. Words: parts.json, systems.

/** Every control, number and series has a word (parts.json, systems.words). */
export type SystemWord =
  | "cells" | "soc" | "amps" | "volts" | "perCell" | "motorVolts"
  | "load" | "rpm" | "target" | "measured" | "output" | "turns"
  | "microsteps" | "current" | "asked" | "position" | "lost" | "rate"
  | "kind" | "diode" | "logicLevel" | "ma" | "peakVolts" | "energyMj" | "spikes"
  | "switches" | "block" | "mm" | "jams"
  | "draught" | "plate" | "sensed";
export type SystemUnit = "" | "V" | "A" | "mA" | "%" | "rpm" | "°C" | "mm" | "mJ" | "1/s";

export type SystemControl =
  | { readonly kind: "slider"; readonly id: SystemWord; readonly min: number; readonly max: number; readonly step: number; readonly initial: number; readonly unit: SystemUnit; readonly scale?: number }
  | { readonly kind: "switch"; readonly id: SystemWord; readonly initial: 0 | 1 }
  | { readonly kind: "choice"; readonly id: SystemWord; readonly values: readonly number[]; readonly initial: number };

export interface SystemReadout {
  readonly id: SystemWord;
  readonly unit: SystemUnit;
}
/** One line of the monitor a second or so: «pid: <target> <measured> <output>». */
export interface SystemChart {
  readonly from: "pid" | "device";
  readonly series: readonly { readonly id: SystemWord; readonly key?: string }[];
  readonly unit: SystemUnit;
  readonly seconds: number;
  /** Fixed ends, so the drawing does not jump. */
  readonly min: number;
  readonly max: number;
}
export type SystemDrawing = "battery" | "wheel" | "stepper" | "coil" | "linear" | "plate";
export type SystemAlert = "low" | "cutoff" | "overCurrent" | "lost" | "spike" | "weakGate" | "jammed" | "shortPulse";

export interface SystemLab {
  readonly device: { readonly model: DeviceModel; readonly pins: Readonly<Record<string, string>>; readonly options: Readonly<Record<string, number>> };
  readonly controls: readonly SystemControl[];
  /** Lines sent to the program's monitor, as buttons. */
  readonly orders: readonly string[];
  readonly readouts: readonly SystemReadout[];
  readonly chart: SystemChart | null;
  /** Overshoot, settling time and final error after each new target, from the monitor's lines. */
  readonly step?: true;
  readonly drawing: SystemDrawing;
  readonly fit?: true;
}

export const SYSTEM_LABS: Readonly<Record<string, SystemLab>> = {
  "SYS-01": {
    device: { model: "battery-pack", pins: { LOAD: "PB1", VBAT: "PC0" }, options: { cells: 3, amps: 3, fast: 60 } },
    controls: [
      { kind: "choice", id: "cells", values: [1, 2, 3], initial: 3 },
      { kind: "slider", id: "amps", min: 0, max: 40, step: 1, initial: 3, unit: "A" },
      { kind: "slider", id: "soc", min: 0, max: 100, step: 1, initial: 100, unit: "%", scale: 0.01 },
    ],
    orders: [],
    readouts: [{ id: "volts", unit: "V" }, { id: "perCell", unit: "V" }, { id: "amps", unit: "A" }, { id: "soc", unit: "%" }],
    chart: { from: "device", series: [{ id: "volts" }], unit: "V", seconds: 60, min: 0, max: 14 },
    drawing: "battery",
    fit: true,
  },
  "SYS-02": {
    device: { model: "encoder-motor", pins: { A: "PD2", B: "PD3", STBY: "PD6", AIN1: "PD7", AIN2: "PB0", PWMA: "PB1" }, options: {} },
    controls: [{ kind: "slider", id: "load", min: 0, max: 100, step: 5, initial: 0, unit: "%", scale: 0.01 }],
    orders: ["sp 60", "sp 150", "sp 260", "sp -100", "windup 1", "windup 0", "kp 3", "kp 0.6", "ki 0", "ki 6"],
    readouts: [{ id: "rpm", unit: "rpm" }, { id: "turns", unit: "" }],
    chart: { from: "pid", series: [{ id: "target" }, { id: "measured" }, { id: "output" }], unit: "rpm", seconds: 10, min: -120, max: 280 },
    step: true,
    drawing: "wheel",
  },
  "SYS-03": {
    device: { model: "step-dir", pins: { STEP: "PD3", DIR: "PB0", ENABLE: "PD7" }, options: { microsteps: 16 } },
    controls: [{ kind: "slider", id: "current", min: 10, max: 100, step: 10, initial: 100, unit: "%", scale: 0.01 }],
    orders: ["va 1", "va -1", "va 0.25", "rampa 0", "rampa 1", "vel 250", "vel 900", "vel 1500"],
    readouts: [{ id: "asked", unit: "" }, { id: "position", unit: "" }, { id: "lost", unit: "" }, { id: "rate", unit: "1/s" }],
    chart: null,
    drawing: "stepper",
  },
  "SYS-04": {
    device: { model: "mosfet-load", pins: { GATE: "PD6" }, options: { gateVolts: 5 } },
    controls: [
      { kind: "switch", id: "diode", initial: 1 },
      { kind: "switch", id: "logicLevel", initial: 1 },
      { kind: "choice", id: "kind", values: [0, 1, 2], initial: 0 },
    ],
    orders: [],
    readouts: [{ id: "ma", unit: "mA" }, { id: "peakVolts", unit: "V" }, { id: "energyMj", unit: "mJ" }, { id: "spikes", unit: "" }],
    chart: { from: "device", series: [{ id: "ma" }], unit: "mA", seconds: 6, min: 0, max: 2100 },
    drawing: "coil",
  },
  "SYS-05": {
    device: { model: "linear-actuator", pins: { IN1: "PD5", IN2: "PD6", HOME: "PD2", END: "PD3", SENSE: "PC0" }, options: {} },
    controls: [
      { kind: "switch", id: "switches", initial: 1 },
      { kind: "slider", id: "block", min: 0, max: 50, step: 5, initial: 0, unit: "mm" },
    ],
    orders: ["sigue"],
    readouts: [{ id: "mm", unit: "mm" }, { id: "ma", unit: "mA" }, { id: "jams", unit: "" }],
    chart: { from: "device", series: [{ id: "ma" }], unit: "mA", seconds: 10, min: 0, max: 700 },
    drawing: "linear",
  },
  "SYS-06": {
    device: { model: "thermal-plate", pins: { HEAT: "PB0", TEMP: "PC0" }, options: { tau: 20, delay: 2 } },
    controls: [{ kind: "slider", id: "draught", min: 0, max: 40, step: 5, initial: 0, unit: "%", scale: 0.01 }],
    orders: ["sp 60", "sp 45", "todo 1", "todo 0", "kp 20", "kp 4", "ki 0", "ki 0.4"],
    readouts: [{ id: "plate", unit: "°C" }, { id: "sensed", unit: "°C" }],
    chart: { from: "pid", series: [{ id: "target" }, { id: "measured" }, { id: "output" }], unit: "°C", seconds: 90, min: 0, max: 100 },
    step: true,
    drawing: "plate",
  },
};

/** «pid: 100 98.5 42.0 …»: target, measured and output of the lab's own loop. */
export function pidLine(line: string): { target: number; measured: number; output: number } | null {
  const m = /^pid: (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(line.trim());
  return m ? { target: Number(m[1]), measured: Number(m[2]), output: Number(m[3]) } : null;
}

const truthy = (v: unknown) => v === true || (typeof v === "number" && v > 0);
/** What the reader is told about the state of the plant, worst first. */
export function alertsOf(s: Readonly<Record<string, unknown>>): readonly SystemAlert[] {
  const flags = typeof s["flags"] === "string" ? s["flags"].split(" ") : [];
  const out: SystemAlert[] = [];
  if (flags.includes("over-current") || flags.includes("short")) out.push("overCurrent");
  if (flags.includes("cutoff")) out.push("cutoff");
  if (flags.includes("low")) out.push("low");
  if (truthy(s["spikes"])) out.push("spike");
  if (truthy(s["weakGate"])) out.push("weakGate");
  if (truthy(s["jammed"])) out.push("jammed");
  if (truthy(s["lost"])) out.push("lost");
  if (truthy(s["short"])) out.push("shortPulse");
  return out;
}

/**
 * What a pack may feed. The driver's and the stepper driver's ranges are from their sheets (Toshiba
 * TB6612FNG, VM 2.5–13.5 V; Allegro A4988, VBB 8–35 V), the Uno's from its own (VIN 7–12 V); the
 * servo's is the catalogue's.
 */
export const PACK_LOADS = [
  { id: "vin", range: { min: 7, max: 12 } },
  { id: "tb6612", range: { min: 2.5, max: 13.5 } },
  { id: "a4988", range: { min: 8, max: 35 } },
  { id: "servo", range: { min: 4.8, max: 6 } },
  { id: "pin5v", range: { min: 0, max: 5.5, forbidden: true } },
] as const satisfies readonly { id: string; range: LoadRange }[];

export const packFits = (cells: number): readonly { readonly id: (typeof PACK_LOADS)[number]["id"]; readonly fit: SourceFit }[] => PACK_LOADS.map((l) => ({ id: l.id, fit: sourceFit(packRange(cells), l.range) }));

/** The duty for a 6 V motor and the fuse for a current, on the lab's pack. */
export const packAdvice = (cells: number, amps: number) => ({
  duty: Math.floor(dutyLimit(6, packRange(cells).max) * 100),
  fuse: fuseFor(amps, maxAmps({ ...LIPO_1500, cells: 1 })),
  minutes: amps > 0 ? (LIPO_1500.capacityMah / 1000 / amps) * 60 : null,
});
