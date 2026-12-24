// Línea T, T2d.9: a robot that stands on two wheels: an inverted pendulum of one degree of freedom, its
// tilt, over wheels that only go forward and back. The motors do not push the body: they move the
// wheels, and the body falls over them or away from them according to how they accelerate:
//   L·θ'' = g·sin θ − a·cos θ + F/m,   a = (vmax·u − v) / τ
// with L the length of a simple pendulum that swings like this body. Its IMU is an MPU-6050 at the axle
// and one wheel has an encoder. Lengths, mass, motor, noise and mounting error are ILLUSTRATIVE.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { Mpu6050 } from "../sensors/models.ts";
import { QuadratureOut } from "./encoder-motor.ts";
import { clamp, follow, Level, seeded, stamp } from "./plant.ts";

export interface BalancerSpec {
  /** Length of the equivalent simple pendulum, m: 4/3 of the height of the centre of a uniform body. */
  readonly length: number;
  readonly mass: number;
  readonly wheelMm: number;
  /** Speed of the wheels at full duty, m/s, and the time constant to get there. */
  readonly vMax: number;
  readonly tauS: number;
  readonly pulsesPerTurn: number;
  /** The IMU is not glued straight, degrees; the gyroscope's offset and both noises. */
  readonly mountDeg: number;
  readonly biasDps: number;
  readonly noiseG: number;
  readonly noiseDps: number;
}
export const BALANCER: BalancerSpec = { length: 0.133, mass: 0.6, wheelMm: 65, vMax: 1.2, tauS: 0.05, pulsesPerTurn: 374, mountDeg: 0.8, biasDps: 1.2, noiseG: 0.02, noiseDps: 0.1 };
/** Past this it lies on the floor, degrees. */
export const FLOOR_DEG = 55;
/** How fast a hand turns it upright, °/s. */
export const HAND_DPS = 120;
const G = 9.81;
const DEG = 180 / Math.PI;
/** No inner step is longer than this, s. */
export const BALANCER_STEP = 200e-6;

export interface BalancerState {
  /** Tilt, rad: + is falling forward. */
  readonly tilt: number;
  /** rad/s */
  readonly rate: number;
  /** Speed of the wheels, m/s, and how far they went, m. */
  readonly v: number;
  readonly x: number;
}
export interface BalancerInputs {
  /** −1…1: the driver's output. */
  readonly drive: number;
  /** A steady push at the body's middle, N. */
  readonly push: number;
  /** Somebody holds it upright. */
  readonly held: boolean;
}
export const UPRIGHT: BalancerState = { tilt: 0, rate: 0, v: 0, x: 0 };

const wheels = (s: BalancerState, u: number, spec: BalancerSpec): number => (spec.vMax * u - s.v) / spec.tauS;

/** The robot `dt` later, in steps of BALANCER_STEP at most (semi-implicit Euler). */
export function stepBalancer(state: BalancerState, u: BalancerInputs, dt: number, spec: BalancerSpec = BALANCER): BalancerState {
  let s = state;
  const n = Math.max(1, Math.ceil(dt / BALANCER_STEP - 1e-9));
  const h = dt / n;
  const floor = FLOOR_DEG / DEG;
  for (let i = 0; i < n; i++) {
    const a = wheels(s, u.drive, spec);
    const v = s.v + a * h;
    const x = s.x + v * h;
    if (u.held) {
      const turn = clamp((0 - s.tilt) / h, -HAND_DPS / DEG, HAND_DPS / DEG);
      s = { tilt: Math.abs(s.tilt + turn * h) < 1e-9 ? 0 : s.tilt + turn * h, rate: turn, v, x };
      continue;
    }
    const rate = s.rate + ((G * Math.sin(s.tilt) - a * Math.cos(s.tilt) + u.push / spec.mass) / spec.length) * h;
    const tilt = s.tilt + rate * h;
    s = Math.abs(tilt) >= floor ? { tilt: Math.sign(tilt) * floor, rate: 0, v, x } : { tilt, rate, v, x };
  }
  return s;
}

/** What an ideal IMU at the axle reads: x forward, z up along the body; g and °/s about y. */
export function imuOf(s: BalancerState, u: BalancerInputs, spec: BalancerSpec = BALANCER): { readonly x: number; readonly z: number; readonly gyroY: number } {
  const a = wheels(s, u.drive, spec) / G;
  return { x: a * Math.cos(s.tilt) - Math.sin(s.tilt), z: a * Math.sin(s.tilt) + Math.cos(s.tilt), gyroY: s.rate * DEG };
}

export function balancer(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  const [a, b] = [pins["A"], pins["B"]];
  if (!a || !b || !io.attach) return null;
  const spec = BALANCER;
  const rnd = seeded(options["seed"] ?? 1);
  const luck = seeded((options["seed"] ?? 1) + 100);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  let s = UPRIGHT;
  let push = 0;
  let held = true;
  let stood = 0;
  let falls = 0;
  let down = false;
  const sync = () => plant.sync();
  const [in1, in2, pwm, stby] = ["AIN1", "AIN2", "PWMA", "STBY"].map((p) => new Level(io, pins[p], sync)) as [Level, Level, Level, Level];
  const now = (): BalancerInputs => ({ drive: stby.high && pwm.high && in1.high !== in2.high ? (in1.high ? 1 : -1) : 0, push, held });
  const out = new QuadratureOut(io, a, b, spec.pulsesPerTurn);
  const plant = follow(
    io,
    QuadratureOut.TICK_US,
    (dt) => {
      s = stepBalancer(s, now(), dt, spec);
      const fell = Math.abs(s.tilt) * DEG >= FLOOR_DEG - 1e-6;
      if (fell && !down) falls++;
      down = fell;
      stood = held || down ? 0 : stood + dt;
    },
    // the encoder turns with the wheel against the body: a tilt also turns it
    () => out.tell((s.x * 1000) / (Math.PI * spec.wheelMm) - s.tilt / (2 * Math.PI)),
  );
  // The chip samples when it is asked, so a reading of several bytes is of one instant.
  const imu = new (class extends Mpu6050 {
    override begin(write: boolean): boolean {
      if (write) {
        sync();
        const m = imuOf(s, now(), spec);
        const [c, n] = [Math.cos(spec.mountDeg / DEG), Math.sin(spec.mountDeg / DEG)];
        this.setMotion([m.x * c - m.z * n + spec.noiseG * gauss(), spec.noiseG * gauss(), m.z * c + m.x * n + spec.noiseG * gauss()], [spec.noiseDps * gauss(), m.gyroY + spec.biasDps + spec.noiseDps * gauss(), spec.noiseDps * gauss()]);
      }
      return super.begin(write);
    }
  })();
  io.attach(imu);
  let last = "";
  return {
    input(v) {
      sync();
      if (typeof v["shove"] === "number") push = clamp(v["shove"], -2, 2);
      if (typeof v["hold"] !== "number" || (v["hold"] !== 0) === held) return;
      held = !held;
      // nobody lets go of it perfectly still
      if (!held) s = { ...s, rate: s.rate + ((luck() < 0.5 ? -1 : 1) * (2 + 2 * luck())) / DEG };
    },
    poll(): DeviceState | null {
      sync();
      const state = { t: stamp(io), tilt: Math.round(s.tilt * DEG * 10) / 10 || 0, speed: Math.round(s.v * 1000) || 0, x: Math.round(s.x * 1000) || 0, stood: Math.floor(stood), falls, fallen: down, held };
      const key = JSON.stringify(state);
      if (key === last) return null;
      last = key;
      return state;
    },
  };
}
