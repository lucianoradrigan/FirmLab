// Línea T, T2.1: what the motor's shaft does while the driver changes its mind. The speed goes to its
// target along an exponential whose time constant depends on the mode: driven, coasting (the outputs
// off) or braked (the motor short-circuited). Solved in closed form, so a step of 100 ms gives the
// same as a hundred of 1 ms, whatever the drawing's frame rate. The constants and the currents are
// illustrative (a small gear motor), not a measurement: the page says so.
import { type MotorMode, type MotorSpec, type MotorState, SMALL_GEAR_MOTOR } from "./dc-motor.ts";

export interface MotorDynamicsSpec extends MotorSpec {
  readonly tauRunMs: number;
  readonly tauCoastMs: number;
  readonly tauBrakeMs: number;
  /** At full duty with the shaft held, mA. */
  readonly stallMa: number;
}
export const GEAR_MOTOR_DYNAMICS: MotorDynamicsSpec = { ...SMALL_GEAR_MOTOR, tauRunMs: 120, tauCoastMs: 350, tauBrakeMs: 40, stallMa: 800 };

export interface MotorShaft {
  readonly rpm: number;
  /** Accumulated, positive CW as `rpm`: it never jumps back. */
  readonly angleRad: number;
  readonly mode: MotorMode;
  readonly currentMa: number;
}
export const STILL_SHAFT: MotorShaft = { rpm: 0, angleRad: 0, mode: "unknown", currentMa: 0 };
/** Slower than this is still: the exponential never gets to zero by itself. */
const STILL_RPM = 0.05;
const RAD_PER_MS = (2 * Math.PI) / 60_000;

const driven = (m: MotorMode) => m === "cw" || m === "ccw";
export const tauOf = (mode: MotorMode, spec: MotorDynamicsSpec): number => (driven(mode) ? spec.tauRunMs : mode === "brake" ? spec.tauBrakeMs : spec.tauCoastMs);

/**
 * The shaft `dtMs` later, towards what the driver asks (`target`). `load` (0…1) takes speed off and
 * puts current on; with 1 the shaft stays held.
 */
export function stepMotor(s: MotorShaft, target: MotorState, dtMs: number, load: number, spec: MotorDynamicsSpec = GEAR_MOTOR_DYNAMICS): MotorShaft {
  const free = 1 - Math.max(0, Math.min(1, load));
  const end = target.rpm * free;
  const tau = tauOf(target.mode, spec);
  const e = Math.exp(-Math.max(0, dtMs) / tau);
  const rpm = end + (s.rpm - end) * e;
  const angleRad = s.angleRad + RAD_PER_MS * (end * dtMs + (s.rpm - end) * tau * (1 - e));
  return { rpm, angleRad, mode: target.mode, currentMa: currentOf(rpm, target, spec) };
}

/** What the shaft draws: its running current, and more the further it is behind what is asked of it. */
function currentOf(rpm: number, target: MotorState, spec: MotorDynamicsSpec): number {
  if (!driven(target.mode)) return spec.idleMa;
  const turning = (rpm / spec.freeRpm) * Math.sign(target.rpm || 1);
  const behind = Math.max(0, target.speed - turning);
  return spec.idleMa + Math.max(0, Math.min(1, turning)) * (spec.fullMa - spec.idleMa) + behind * spec.stallMa;
}

/** Whether nothing moves any more, and it can stop being drawn. */
export const isStill = (s: MotorShaft, target: MotorState): boolean => target.rpm === 0 && Math.abs(s.rpm) < STILL_RPM;

/** How long before an instant a shaft's story still matters: several times its longest constant. */
const WARM_UP_MS = 2500;
/** The driver's pins are looked at this often between two instants. */
const LOOK_MS = 5;

/**
 * One motor followed along a run: `at(t)` goes on from the last instant asked for. A jump (the
 * student goes back over the recording, or a new run) starts again a little before it, so the same
 * instant shows the same speed.
 */
export class MotorTrack {
  load = 0;
  private shaft: MotorShaft = STILL_SHAFT;
  private last = -Infinity;
  private readonly targetAt: (t: number) => MotorState;
  private readonly spec: MotorDynamicsSpec;

  constructor(targetAt: (t: number) => MotorState, spec: MotorDynamicsSpec = GEAR_MOTOR_DYNAMICS) {
    this.targetAt = targetAt;
    this.spec = spec;
  }

  at(t: number): MotorShaft {
    // Two views of the same run ask a frame apart: the later one already answered.
    if (t <= this.last && this.last - t < 100) return this.shaft;
    if (t < this.last || t - this.last > WARM_UP_MS) {
      this.last = Math.max(0, t - WARM_UP_MS);
      this.shaft = { ...STILL_SHAFT, angleRad: this.shaft.angleRad };
    }
    while (this.last < t) {
      // On a grid of the run's own time: the frame rate does not change what is seen.
      const from = Math.floor(this.last / LOOK_MS) * LOOK_MS;
      const next = Math.min(t, from + LOOK_MS);
      this.shaft = stepMotor(this.shaft, this.targetAt(from), next - this.last, this.load, this.spec);
      this.last = next;
    }
    const target = this.targetAt(t);
    if (isStill(this.shaft, target)) this.shaft = { ...this.shaft, rpm: 0, mode: target.mode };
    return this.shaft;
  }
}
