// Línea T, T2d.6: a robot on two wheels with encoders. The program only sees its encoders and works out
// where it is (odometry); this model knows where it really is. Ideal, the two agree. Real, one wheel is
// a little smaller, the wheels are not exactly where the drawing says and they slip a little, from a
// seed: the same run every time. All the sizes and errors are ILLUSTRATIVE.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { ENCODER_MOTOR, QuadratureOut, type ShaftState, stepShaft } from "./encoder-motor.ts";
import { follow, Level, seeded, stamp } from "./plant.ts";

export interface Pose {
  readonly x: number;
  readonly y: number;
  /** Radians, counterclockwise from +x. */
  readonly heading: number;
}
export interface RoverErrors {
  /** The right wheel's size against the drawing's, and the distance between wheels. */
  readonly right: number;
  readonly track: number;
  /** How much of each move a wheel may slip. */
  readonly slip: number;
}
export const ROVER = { wheelMm: 65, trackMm: 130 } as const;
export const IDEAL: RoverErrors = { right: 1, track: 1, slip: 0 };
export const REAL: RoverErrors = { right: 0.99, track: 1.02, slip: 0.01 };
export const START: Pose = { x: 0, y: 0, heading: 0 };

/** The pose after each wheel rolled this much, mm: exact for an arc. */
export function roll(p: Pose, left: number, right: number, track: number = ROVER.trackMm): Pose {
  const turn = (right - left) / track;
  const go = (left + right) / 2;
  // the chord of the arc: sin(x)/x, close to 1 for a small turn
  const chord = Math.abs(turn) < 1e-9 ? go : (go * Math.sin(turn / 2)) / (turn / 2);
  return { x: p.x + chord * Math.cos(p.heading + turn / 2), y: p.y + chord * Math.sin(p.heading + turn / 2), heading: p.heading + turn };
}

export function rover(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  const [la, lb, ra, rb] = [pins["LA"], pins["LB"], pins["RA"], pins["RB"]];
  if (!la || !lb || !ra || !rb) return null;
  let errors = IDEAL;
  let rnd = seeded(options["seed"] ?? 1);
  let pose = START;
  let path: number[] = [0, 0];
  let wheels: [ShaftState, ShaftState] = [{ rpm: 0, turns: 0 }, { rpm: 0, turns: 0 }];
  const sync = () => plant.sync();
  const drive = (["L", "R"] as const).map((s) => ({ pwm: new Level(io, pins[`${s}PWM`], sync), back: new Level(io, pins[`${s}DIR`], sync) }));
  const out = [new QuadratureOut(io, la, lb, ENCODER_MOTOR.pulsesPerTurn), new QuadratureOut(io, ra, rb, ENCODER_MOTOR.pulsesPerTurn)];
  const mm = Math.PI * ROVER.wheelMm;
  const plant = follow(
    io,
    QuadratureOut.TICK_US,
    (dt) => {
      const next = wheels.map((w, i) => {
        const d = drive[i]!;
        return stepShaft(w, d.pwm.high ? (d.back.high ? -1 : 1) * ENCODER_MOTOR.freeRpm : 0, ENCODER_MOTOR.tauRunS, dt);
      }) as [ShaftState, ShaftState];
      const rolled = next.map((w, i) => (w.turns - wheels[i]!.turns) * mm * (i === 1 ? errors.right : 1) * (1 - errors.slip * rnd()));
      wheels = next;
      pose = roll(pose, rolled[0]!, rolled[1]!, ROVER.trackMm * errors.track);
      const n = path.length;
      if (Math.hypot(pose.x - path[n - 2]!, pose.y - path[n - 1]!) > 25 && n < 1200) path.push(Math.round(pose.x), Math.round(pose.y));
    },
    () => out.forEach((o, i) => o.tell(wheels[i]!.turns)),
  );
  let last = "";
  return {
    input(v) {
      sync();
      // the robot goes back to its start mark, with the same luck
      if (typeof v["real"] === "number") {
        errors = v["real"] ? REAL : IDEAL;
        rnd = seeded(options["seed"] ?? 1);
        pose = START;
        path = [0, 0];
      }
    },
    poll(): DeviceState | null {
      sync();
      const deg = (pose.heading * 180) / Math.PI;
      const state = { t: stamp(io), x: Math.round(pose.x), y: Math.round(pose.y), heading: Math.round((((deg % 360) + 540) % 360 - 180) * 10) / 10, gap: Math.round(Math.hypot(pose.x, pose.y)), path };
      const key = JSON.stringify(state);
      if (key === last) return null;
      last = key;
      return { ...state, path: [...path] };
    },
  };
}
