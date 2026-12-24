// Línea T, T2d.1: a brushless motor behind an ESC, fed by a LiPo pack. The ESC listens to a servo pulse
// (1000 µs = stop, 2000 µs = full) and arms only after a while at minimum, so a program that starts with
// the throttle up never turns the motor. Free speed is KV × volts × throttle; a propeller asks for a
// current that grows with the speed squared. Resistance, propeller and arming times are ILLUSTRATIVE:
// each ESC has its own, in its manual.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { type BatterySpec, freshBattery, LIPO_1500, stepBattery } from "../power/battery.ts";
import { clamp, follow, stamp } from "./plant.ts";

export type EscPhase = "off" | "noMinimum" | "arming" | "ready" | "spinning" | "lost";
export interface EscSpec {
  readonly minUs: number;
  readonly maxUs: number;
  /** At or under this it counts as minimum, µs. */
  readonly idleUs: number;
  readonly armS: number;
  /** No pulse for this long: the signal is lost. */
  readonly lostS: number;
}
export const ESC: EscSpec = { minUs: 1000, maxUs: 2000, idleUs: 1050, armS: 1, lostS: 0.25 };
export interface EscState {
  readonly phase: EscPhase;
  /** How long it has been at minimum, s. */
  readonly held: number;
}
export const ESC_START: EscState = { phase: "off", held: 0 };

/** The ESC `dt` later with a pulse of `us` on its input (null: none). */
export function stepEsc(s: EscState, us: number | null, dt: number, spec: EscSpec = ESC): EscState {
  if (us === null) return { phase: s.phase === "off" ? "off" : "lost", held: 0 };
  const idle = us <= spec.idleUs;
  if (s.phase === "ready" || s.phase === "spinning") return { phase: idle ? "ready" : "spinning", held: s.held };
  if (!idle) return { phase: "noMinimum", held: 0 };
  const held = s.held + dt;
  return held >= spec.armS ? { phase: "ready", held } : { phase: "arming", held };
}
export const throttleOf = (us: number, spec: EscSpec = ESC): number => clamp((us - spec.minUs) / (spec.maxUs - spec.minUs), 0, 1);

export interface BrushlessSpec {
  /** rpm per volt. */
  readonly kv: number;
  readonly ohm: number;
  /** Propeller current: amps per rpm². */
  readonly prop: number;
  readonly tauS: number;
}
export const BRUSHLESS: BrushlessSpec = { kv: 1000, ohm: 0.1, prop: 1.5e-7, tauS: 0.15 };
/** Steady speed and current at these volts and throttle: free, or with the propeller's current through R. */
export function brushless(m: BrushlessSpec, volts: number, throttle: number, propeller: boolean): { readonly rpm: number; readonly amps: number } {
  const free = m.kv * volts * throttle;
  if (!propeller) return { rpm: free, amps: 0 };
  const a = m.kv * m.ohm * m.prop;
  const rpm = (-1 + Math.sqrt(1 + 4 * a * free)) / (2 * a);
  return { rpm, amps: m.prop * rpm * rpm };
}

export function escMotor(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  const signal = pins["SIGNAL"];
  if (!signal) return null;
  const motor: BrushlessSpec = { ...BRUSHLESS, kv: options["kv"] ?? BRUSHLESS.kv };
  const fast = options["fast"] ?? 10;
  let pack: BatterySpec = { ...LIPO_1500, cells: options["cells"] === 3 ? 3 : 2 };
  let battery = freshBattery(pack);
  let esc = ESC_START;
  let [power, wire, propeller] = [true, true, false];
  let rise: number | null = null;
  let us: number | null = null;
  let seen = Number.NEGATIVE_INFINITY;
  let rpm = 0;
  let amps = 0;
  io.watch(signal, (level, cycle) => {
    if (level === 1) rise = cycle;
    else if (level === 0 && rise !== null) {
      const width = ((cycle - rise) / io.hz) * 1e6;
      rise = null;
      if (!wire || width < 800 || width > 2200) return;
      us = width;
      seen = cycle / io.hz;
    }
  });
  const plant = follow(io, 5000, (dt) => {
    const heard = us !== null && io.now() / io.hz - seen < ESC.lostS ? us : null;
    esc = power ? stepEsc(esc, heard, dt) : ESC_START;
    const throttle = esc.phase === "spinning" && heard !== null ? throttleOf(heard) : 0;
    const to = brushless(motor, battery.volts, throttle, propeller);
    amps = to.amps;
    rpm = to.rpm + (rpm - to.rpm) * Math.exp(-dt / (throttle > 0 ? motor.tauS : 4 * motor.tauS));
    battery = stepBattery(battery, amps * throttle, dt * 1000 * fast, pack);
  });
  let last = "";
  return {
    input(v) {
      plant.sync();
      if (typeof v["power"] === "number") power = v["power"] !== 0;
      if (typeof v["wire"] === "number") wire = v["wire"] !== 0;
      if (typeof v["propeller"] === "number") propeller = v["propeller"] !== 0;
      const cells = v["cells"];
      if ((cells === 2 || cells === 3) && cells !== pack.cells) {
        pack = { ...pack, cells };
        battery = freshBattery(pack);
      }
    },
    poll(): DeviceState | null {
      plant.sync();
      const out = { t: stamp(io), phase: esc.phase, us: us === null ? 0 : Math.round(us), rpm: Math.round(rpm / 10) * 10, amps: Math.round(amps * 10) / 10, volts: Math.round(battery.volts * 100) / 100, soc: Math.round(battery.soc * 100), flags: battery.flags.join(" ") };
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
