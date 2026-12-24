// Línea T, T2d.2: a three-phase gimbal motor and its bridge, for a field-oriented control written in C
// and compiled to WebAssembly («your algorithm, modelled hardware»: no board here has the timer the real
// one needs). The program gives three duties each 100 µs (10 kHz) and gets back the phase currents and
// the shaft's angle; between two of them the plant takes ten steps of 10 µs. The bridge is ideal and
// averaged: no ripple and no dead time. All the motor's figures are ILLUSTRATIVE.
//
//   L·di/dt = v − R·i − e        e = λ·ωe·(−sin θe, cos θe)        torque = 1.5·p·λ·iq
import type { DeviceState } from "../parts/devices.ts";
import { AS5600_COUNTS } from "../sensors/as5600.ts";
import { clamp } from "./plant.ts";

export const FOC_MOTOR = {
  polePairs: 7,
  ohm: 4,
  henry: 0.002,
  /** The magnets' flux in each phase, Wb. */
  flux: 0.008,
  /** Rotor and camera, kg·m². */
  inertia: 6e-5,
  /** Viscous friction, N·m·s/rad, and dry friction, N·m. */
  viscous: 1e-4,
  dry: 0.001,
  /** 2S, nominal. */
  bus: 7.4,
  /** Where the sensor's zero falls, in electrical degrees from phase A: a program has to find it. */
  sensorOffsetDeg: 125,
} as const;

/** The program's period, s, and the plant's steps in it. */
export const FOC_PERIOD_S = 1e-4;
const STEPS = 10;
/** The AS5600 is read a thousand times a second: its I²C does not reach 10 kHz. */
export const FOC_ANGLE_EVERY = 10;

export type AlphaBeta = readonly [alpha: number, beta: number];
export type Dq = readonly [d: number, q: number];

/** Three phase quantities that add up to zero, as a vector (amplitude invariant). */
export const clarke = (a: number, b: number, c: number): AlphaBeta => [(2 * a - b - c) / 3, (b - c) / Math.sqrt(3)];
export const inverseClarke = (alpha: number, beta: number): readonly [number, number, number] => {
  const s = (Math.sqrt(3) / 2) * beta;
  return [alpha, -alpha / 2 + s, -alpha / 2 - s];
};
/** The same vector seen from the rotor, at `theta` electrical radians. */
export const park = (alpha: number, beta: number, theta: number): Dq => [
  alpha * Math.cos(theta) + beta * Math.sin(theta),
  -alpha * Math.sin(theta) + beta * Math.cos(theta),
];
export const inversePark = (d: number, q: number, theta: number): AlphaBeta => [
  d * Math.cos(theta) - q * Math.sin(theta),
  d * Math.sin(theta) + q * Math.cos(theta),
];

export interface FocState {
  readonly alpha: number;
  readonly beta: number;
  /** The shaft, mechanical rad and rad/s. */
  readonly angle: number;
  readonly speed: number;
}
export const FOC_START: FocState = { alpha: 0, beta: 0, angle: 0, speed: 0 };

/** One step of `dt` with three duties (0…1); `load` is a torque against the shaft, N·m. */
export function stepFoc(s: FocState, duties: readonly [number, number, number], load: number, dt: number, m = FOC_MOTOR): FocState {
  const [da, db, dc] = duties.map((d) => clamp(d, 0, 1)) as [number, number, number];
  const [va, vb] = clarke(da * m.bus, db * m.bus, dc * m.bus);
  const theta = m.polePairs * s.angle;
  const e = m.flux * m.polePairs * s.speed;
  const alpha = s.alpha + ((va - m.ohm * s.alpha + e * Math.sin(theta)) / m.henry) * dt;
  const beta = s.beta + ((vb - m.ohm * s.beta - e * Math.cos(theta)) / m.henry) * dt;
  const drive = 1.5 * m.polePairs * m.flux * park(alpha, beta, theta)[1] + load - m.viscous * s.speed;
  // Dry friction holds a still shaft, and never turns it round by itself.
  let speed = s.speed;
  if (speed === 0) speed = Math.abs(drive) <= m.dry ? 0 : ((drive - Math.sign(drive) * m.dry) / m.inertia) * dt;
  else {
    speed += ((drive - Math.sign(s.speed) * m.dry) / m.inertia) * dt;
    if (speed * s.speed < 0 && Math.abs(drive) <= m.dry) speed = 0;
  }
  return { alpha, beta, speed, angle: s.angle + speed * dt };
}

/** What the program reads after each period (tools/wasm/compat/include/firmlab_motor.h). */
export interface FocReading {
  readonly ia: number;
  readonly ib: number;
  readonly ic: number;
  /** The AS5600's count, 0–4095, a new one each millisecond. */
  readonly count: number;
  /** The page's sliders: where to go, and an error put into the alignment on purpose. */
  readonly targetDeg: number;
  readonly errorDeg: number;
}

const DEG = 180 / Math.PI;
const round = (v: number, d: number) => Number(v.toFixed(d));

/** The motor on the bench, driven by a program: it keeps the state and tells the page about it. */
export class FocMotor {
  private s = FOC_START;
  private periods = 0;
  private count = 0;
  private values = { target: 0, error: 0, push: 0 };
  /** Smoothed over some 50 ms, for the eye. */
  private d = 0;
  private q = 0;
  private told = -1;
  constructor() {
    this.sample();
  }
  private sample(): void {
    const m = FOC_MOTOR;
    const turns = this.s.angle / (2 * Math.PI) + m.sensorOffsetDeg / 360 / m.polePairs;
    this.count = Math.floor((turns - Math.floor(turns)) * AS5600_COUNTS) % AS5600_COUNTS;
  }
  input(values: Readonly<Record<string, number>>): void {
    for (const k of ["target", "error", "push"] as const) if (Number.isFinite(values[k])) this.values[k] = values[k]!;
  }
  read(): FocReading {
    const [ia, ib, ic] = inverseClarke(this.s.alpha, this.s.beta);
    return { ia, ib, ic, count: this.count, targetDeg: this.values.target, errorDeg: this.values.error };
  }
  /** One period of 100 µs with these duties. */
  drive(a: number, b: number, c: number): FocReading {
    const duties = [a, b, c].map((d) => (Number.isFinite(d) ? d : 0)) as [number, number, number];
    for (let i = 0; i < STEPS; i++) this.s = stepFoc(this.s, duties, this.values.push / 1000, FOC_PERIOD_S / STEPS);
    const [d, q] = park(this.s.alpha, this.s.beta, FOC_MOTOR.polePairs * this.s.angle);
    this.d += (d - this.d) * 0.002;
    this.q += (q - this.q) * 0.002;
    this.periods++;
    if (this.periods % FOC_ANGLE_EVERY === 0) this.sample();
    return this.read();
  }
  get seconds(): number {
    return this.periods * FOC_PERIOD_S;
  }
  get state(): FocState {
    return this.s;
  }
  poll(): DeviceState | null {
    const t = Math.round(this.seconds * 20) / 20;
    if (t === this.told) return null;
    this.told = t;
    // The angle as its sensor's zero sees it, so that it can be compared with the target.
    const degrees = this.s.angle * DEG + FOC_MOTOR.sensorOffsetDeg / FOC_MOTOR.polePairs;
    return {
      t,
      degrees: round(degrees, 2),
      target: this.values.target,
      rpm: round((this.s.speed * 60) / (2 * Math.PI), 1),
      id: round(this.d, 3),
      iq: round(this.q, 3),
      wasted: Math.abs(this.d) > 0.15 && Math.abs(this.d) > Math.abs(this.q),
      runaway: Math.abs(this.s.speed) > 40,
    };
  }
}
