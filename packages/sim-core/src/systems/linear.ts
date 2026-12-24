// Línea T, T2c.8: a linear actuator (a motor with a screw) and its two limit switches, which close to
// GND at each end. Past an end there is only the mechanical stop: the motor stalls and its current
// goes up, which the program can read as volts on an analog pin. Stroke, speed and currents are
// ILLUSTRATIVE (a small 6 V actuator).
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { clamp, follow, Level, stamp } from "./plant.ts";

export interface LinearSpec {
  readonly strokeMm: number;
  readonly mmPerS: number;
  readonly runMa: number;
  readonly stallMa: number;
  /** Current sense: volts per amp on the analog pin. */
  readonly voltsPerAmp: number;
}
export const ACTUATOR: LinearSpec = { strokeMm: 50, mmPerS: 15, runMa: 120, stallMa: 650, voltsPerAmp: 5 };
/** The switches are this far from the mechanical ends. */
export const SWITCH_MM = 2;
/** How thick the thing in the way is: each side of it stops the rod. */
export const BLOCK_MM = 2;
/** Held against the stop longer than this, it is a jam. */
export const JAM_S = 0.25;

export interface LinearState {
  readonly mm: number;
  readonly ma: number;
  /** How long it has been pushing against a stop, s. */
  readonly pushingS: number;
}
export const LINEAR_START: LinearState = { mm: 20, ma: 0, pushingS: 0 };

/** `drive` −1…1: out is positive. `block`: something in the way at this position, mm. */
export function stepLinear(s: LinearState, drive: number, dt: number, spec: LinearSpec = ACTUATOR, block: number | null = null): LinearState {
  if (drive === 0) return { mm: s.mm, ma: 0, pushingS: 0 };
  // it stops the rod from whichever side it comes
  const top = block !== null && s.mm <= block ? Math.min(block, spec.strokeMm) : spec.strokeMm;
  const bottom = block !== null && s.mm >= block + BLOCK_MM ? block + BLOCK_MM : 0;
  const want = s.mm + drive * spec.mmPerS * dt;
  const mm = clamp(want, bottom, top);
  const against = mm !== want;
  return { mm, ma: Math.abs(drive) * (against ? spec.stallMa : spec.runMa), pushingS: against ? s.pushingS + dt : 0 };
}

export const switchesAt = (mm: number, spec: LinearSpec = ACTUATOR): { readonly home: boolean; readonly end: boolean } => ({ home: mm <= SWITCH_MM, end: mm >= spec.strokeMm - SWITCH_MM });

export function linearActuator(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  if (!pins["IN1"] || !pins["IN2"]) return null;
  let fitted = (options["switches"] ?? 1) !== 0;
  let block: number | null = null;
  let s = LINEAR_START;
  let jams = 0;
  const sync = () => plant.sync();
  const in1 = new Level(io, pins["IN1"], sync);
  const in2 = new Level(io, pins["IN2"], sync);
  // the current filtered as a sense amplifier would (the PWM is much faster than this)
  let sensed = 0;
  const tell = () => {
    const at = switchesAt(s.mm);
    if (pins["HOME"]) io.drive(pins["HOME"], fitted && at.home ? 0 : 1);
    if (pins["END"]) io.drive(pins["END"], fitted && at.end ? 0 : 1);
    if (pins["SENSE"]) io.volts?.(pins["SENSE"], Math.min(5, (sensed / 1000) * ACTUATOR.voltsPerAmp));
  };
  const plant = follow(
    io,
    1000,
    (dt) => {
      const before = s.pushingS;
      s = stepLinear(s, (in1.high ? 1 : 0) - (in2.high ? 1 : 0), dt, ACTUATOR, block);
      sensed += (s.ma - sensed) * (1 - Math.exp(-dt / 0.02));
      if (before < JAM_S && s.pushingS >= JAM_S) jams++;
    },
    tell,
  );
  tell();
  let last = "";
  return {
    input(v) {
      sync();
      if (typeof v["switches"] === "number") fitted = v["switches"] !== 0;
      if (typeof v["block"] === "number") block = v["block"] > 0 ? v["block"] : null;
      tell();
    },
    poll(): DeviceState | null {
      sync();
      const at = switchesAt(s.mm);
      const out = { t: stamp(io), mm: Math.round(s.mm * 10) / 10, ma: Math.round(sensed), home: fitted && at.home, end: fitted && at.end, jammed: s.pushingS >= JAM_S, jams, switches: fitted, block: block ?? 0 };
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
