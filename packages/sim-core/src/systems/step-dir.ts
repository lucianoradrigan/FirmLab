// Línea T, T2c.6: a NEMA 17 behind a STEP/DIR driver. The driver's figures are from its sheets: the
// A4988 (Allegro, Table "timing": STEP high and low 1 µs each at least; supply 8–35 V; ITripMAX =
// VREF / (8 × RS)), the DRV8825 (TI SLVSA73: 1.9 µs each; 8.2–45 V; ICHOP = VREF / (5 × RISENSE)) and
// the TMC2209 (Trinamic, Rev. 1.09: 100 ns each, p. 63; 5.5–29 V, p. 75; 1/8 to 1/64 by MS1 and MS2, p. 14).
// What the rotor follows is ILLUSTRATIVE: it starts by itself up to a rate, goes faster only if the
// rate rises little by little, and beyond that it loses its steps. All in full steps per second.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { Level } from "./plant.ts";

export const STEPS_PER_TURN = 200;
export interface StepDriver {
  readonly minPulseUs: number;
  readonly microsteps: readonly number[];
  readonly supply: { readonly min: number; readonly max: number };
  /** Current limit, A: from the reference voltage and the sense resistor. */
  readonly amps: (vref: number, senseOhm: number) => number;
}
export const STEP_DRIVERS: Readonly<Record<"a4988" | "drv8825" | "tmc2209", StepDriver>> = {
  a4988: { minPulseUs: 1, microsteps: [1, 2, 4, 8, 16], supply: { min: 8, max: 35 }, amps: (vref, ohm) => vref / (8 * ohm) },
  drv8825: { minPulseUs: 1.9, microsteps: [1, 2, 4, 8, 16, 32], supply: { min: 8.2, max: 45 }, amps: (vref, ohm) => vref / (5 * ohm) },
  // RMS, not peak (p. 53): 325 mV over the resistor and 20 mΩ of its own; 2.5 V or more is the whole of it.
  tmc2209: { minPulseUs: 0.1, microsteps: [8, 16, 32, 64], supply: { min: 5.5, max: 29 }, amps: (vref, ohm) => ((0.325 / (ohm + 0.02)) * Math.SQRT1_2 * Math.min(vref, 2.5)) / 2.5 },
};
export const currentLimit = (d: StepDriver, vref: number, senseOhm: number): number => d.amps(vref, senseOhm);
/** Time between pulses for a speed, µs. */
export const pulsePeriodUs = (rpm: number, microsteps: number): number => 60e6 / (rpm * STEPS_PER_TURN * microsteps);

export interface RotorLimits {
  /** Rate it starts and stops at without a ramp, full steps/s. */
  readonly start: number;
  readonly max: number;
  /** How fast the rate may rise, full steps/s². */
  readonly accel: number;
}
export const NEMA17: RotorLimits = { start: 300, max: 1500, accel: 3000 };

export interface RotorState {
  /** Where the rotor is and where the driver believes it is, in microsteps. */
  readonly position: number;
  readonly asked: number;
  readonly lost: number;
  /** The rate the rotor keeps up with, full steps/s. */
  readonly rate: number;
  readonly dir: 1 | -1;
  /** Pulses since the last full step, and when that one was. */
  readonly part: number;
  readonly lastFullS: number | null;
}
export const ROTOR_START: RotorState = { position: 0, asked: 0, lost: 0, rate: 0, dir: 1, part: 0, lastFullS: null };

/**
 * One pulse of STEP at `t` seconds. The rotor's own inertia does not see one late microstep: whether it
 * keeps up is judged over each full step. A lost full step is one it does not make: it stays behind.
 */
export function pulse(s: RotorState, t: number, dir: 1 | -1, microsteps: number, lim: RotorLimits = NEMA17): RotorState {
  const turned = dir !== s.dir;
  const part = turned ? 1 : s.part + 1;
  const next = { ...s, position: s.position + dir, asked: s.asked + dir, dir, part };
  if (part < microsteps) return turned ? { ...next, rate: 0 } : next;
  const gap = s.lastFullS === null ? Number.POSITIVE_INFINITY : t - s.lastFullS;
  const rate = 1 / gap;
  // turned round, or stopped for a while: it starts again
  const from = turned || gap > 0.1 ? 0 : s.rate;
  const follows = rate <= Math.min(lim.max, Math.max(lim.start, from + lim.accel * gap)) * 1.02;
  const slip = follows ? 0 : microsteps;
  return { ...next, part: 0, lastFullS: t, rate: follows ? rate : 0, position: next.position - dir * slip, lost: s.lost + slip };
}

/** Step times of a trapezoidal move, seconds: rises, cruises and falls at `accel`. */
export function trapezoid(steps: number, cruise: number, accel: number): number[] {
  const up = Math.min(steps / 2, (cruise * cruise) / (2 * accel));
  const top = Math.sqrt(2 * accel * up);
  const tUp = top / accel;
  const flat = steps - 2 * up;
  return Array.from({ length: steps }, (_, i) => {
    const x = i + 1;
    if (x <= up) return Math.sqrt((2 * x) / accel);
    if (x <= up + flat) return tUp + (x - up) / top;
    return 2 * tUp + flat / top - Math.sqrt(Math.max(0, (2 * (steps - x)) / accel));
  });
}

export function stepDirMotor(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  const step = pins["STEP"];
  if (!step || !pins["DIR"]) return null;
  const driver = options["tmc2209"] ? STEP_DRIVERS.tmc2209 : options["drv8825"] ? STEP_DRIVERS.drv8825 : STEP_DRIVERS.a4988;
  let micro = options["microsteps"] ?? 16;
  let rotor = ROTOR_START;
  let short = 0;
  let edge: number | null = null;
  let current = 1;
  const dir = new Level(io, pins["DIR"], () => {});
  const enable = new Level(io, pins["ENABLE"], () => {});
  // ENABLE works at a low level; unwired, both boards pull it low (enabled)
  const sleep = new Level(io, pins["SLEEP"], () => {});
  // Línea P, P3: SLEEP and RESET together on a pin (DRV8825): low, it does not listen
  const on = () => (!pins["ENABLE"] || enable.now === 0) && (!pins["SLEEP"] || sleep.high);
  io.watch(step, (level, cycle) => {
    const t = cycle / io.hz;
    const width = edge === null ? Number.POSITIVE_INFINITY : (t - edge) * 1e6;
    edge = t;
    if (width < driver.minPulseUs - 1e-6) {
      short++;
      return;
    }
    if (level !== 1 || !on()) return;
    const lim: RotorLimits = { start: NEMA17.start * current, max: NEMA17.max * current, accel: NEMA17.accel * current };
    rotor = pulse(rotor, t, dir.high ? 1 : -1, micro, lim);
  });
  let last = "";
  return {
    input(v) {
      if (typeof v["microsteps"] === "number" && driver.microsteps.includes(v["microsteps"])) micro = v["microsteps"];
      // the current limit as a share of the motor's rated current: less current, less torque
      if (typeof v["current"] === "number") current = Math.max(0.05, Math.min(1, v["current"]));
    },
    poll(): DeviceState | null {
      const idle = edge === null || io.now() / io.hz - edge > 0.1;
      const out = { position: rotor.position, asked: rotor.asked, lost: rotor.lost, short, rate: idle ? 0 : Math.round(rotor.rate), microsteps: micro, enabled: on() };
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
