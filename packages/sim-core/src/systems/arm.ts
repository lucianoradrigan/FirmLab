// Línea T, T2d.4–T2d.5: an arm of four axes (base, shoulder, elbow, wrist), its servos fed by a PCA9685.
// Angles in degrees: the base from the front, the shoulder from the horizontal, the elbow and the wrist
// from the link before them. Lengths, limits and speeds are ILLUSTRATIVE.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { Pca9685 } from "../sensors/pca9685.ts";
import { clamp, follow, stamp } from "./plant.ts";

export type Joints = readonly [base: number, shoulder: number, elbow: number, wrist: number];
export interface ArmPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The tool's tilt: −90 points down. */
  readonly pitch: number;
}
export const ARM = { base: 60, upper: 80, fore: 80, tool: 50 } as const;
export const JOINT_LIMITS: readonly (readonly [number, number])[] = [[-90, 90], [0, 180], [-150, 0], [-90, 90]];
const RAD = Math.PI / 180;

/** The points of the arm in its own plane: distance from the axis and height. */
export function armPoints([, s, e, w]: Joints): readonly (readonly [number, number])[] {
  const [a, b, c] = [s * RAD, (s + e) * RAD, (s + e + w) * RAD];
  const p1 = [ARM.upper * Math.cos(a), ARM.base + ARM.upper * Math.sin(a)] as const;
  const p2 = [p1[0] + ARM.fore * Math.cos(b), p1[1] + ARM.fore * Math.sin(b)] as const;
  return [[0, 0], [0, ARM.base], p1, p2, [p2[0] + ARM.tool * Math.cos(c), p2[1] + ARM.tool * Math.sin(c)]];
}
export function forward(j: Joints): ArmPose {
  const [r, z] = armPoints(j)[4]!;
  return { x: r * Math.cos(j[0] * RAD), y: r * Math.sin(j[0] * RAD), z, pitch: j[1] + j[2] + j[3] };
}
export type ArmAnswer = { readonly joints: Joints } | { readonly why: "far" | "near" | "limit" };
/** The joints for a pose, elbow up; or why there are none. */
export function inverse(p: ArmPose): ArmAnswer {
  const r = Math.hypot(p.x, p.y);
  const base = r < 1e-9 ? 0 : Math.atan2(p.y, p.x) / RAD;
  // the wrist: the tool's end, back along the tool
  const wr = r - ARM.tool * Math.cos(p.pitch * RAD);
  const wz = p.z - ARM.base - ARM.tool * Math.sin(p.pitch * RAD);
  const d = Math.hypot(wr, wz);
  if (d > ARM.upper + ARM.fore + 1e-9) return { why: "far" };
  if (d < Math.abs(ARM.upper - ARM.fore) + 1e-6) return { why: "near" };
  const cosE = clamp((d * d - ARM.upper ** 2 - ARM.fore ** 2) / (2 * ARM.upper * ARM.fore), -1, 1);
  const elbow = -Math.acos(cosE) / RAD;
  const shoulder = (Math.atan2(wz, wr) - Math.atan2(ARM.fore * Math.sin(elbow * RAD), ARM.upper + ARM.fore * cosE)) / RAD;
  const joints: Joints = [base, shoulder, elbow, p.pitch - shoulder - elbow];
  return joints.every((v, i) => v >= JOINT_LIMITS[i]![0] - 1e-6 && v <= JOINT_LIMITS[i]![1] + 1e-6) ? { joints } : { why: "limit" };
}

/** A servo's pulse for its shaft at 0…180°, and what each joint calls 0. */
export const SERVO_US = { min: 500, max: 2500 } as const;
export const JOINT_ZERO: Joints = [90, 0, 180, 90];
export const angleOf = (us: number): number => clamp(((us - SERVO_US.min) / (SERVO_US.max - SERVO_US.min)) * 180, 0, 180);
/** 60° in 0.16 s. */
const SERVO_DEG_S = 60 / 0.16;

export function pcaArm(io: PinIo): PinDevice | null {
  if (!io.attach) return null;
  const chip = new Pca9685();
  io.attach(chip);
  // folded, as someone left it
  let joints: number[] = [0, 90, -90, 0];
  let stalled = 0;
  const plant = follow(io, 5000, (dt) => {
    joints = joints.map((now, i) => {
      const us = chip.pulseUs(i);
      // a servo understands a pulse every 20 ms or so
      if (us === null || chip.hz < 40 || chip.hz > 60) return now;
      const [lo, hi] = JOINT_LIMITS[i]!;
      const want = angleOf(us) - JOINT_ZERO[i]!;
      if (want < lo - 1 || want > hi + 1) stalled++;
      return now + clamp(clamp(want, lo, hi) - now, -SERVO_DEG_S * dt, SERVO_DEG_S * dt);
    });
  });
  let last = "";
  return {
    input() {},
    poll(): DeviceState | null {
      plant.sync();
      const j = joints as unknown as Joints;
      const p = forward(j);
      const r1 = (v: number) => Math.round(v * 10) / 10;
      const out = { t: stamp(io), joints: joints.map(r1), x: r1(p.x), y: r1(p.y), z: r1(p.z), hz: Math.round(chip.hz * 100) / 100, prescale: chip.scale, asleep: chip.asleep, refused: chip.refused, limit: stalled > 0, points: armPoints(j).flat().map(r1) };
      stalled = 0;
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
