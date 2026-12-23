// Línea T, T2b.6: a continuous rotation servo (FEETECH FS90R class). The same pulse as a position
// servo, but it asks for a speed: 1.5 ms is still, and the further from it the faster, to one side or
// the other. It has no position to report. The shaft follows as a DC motor's does
// (dc-motor-dynamics.ts), which here is illustrative.
//
// FEETECH FS90R V2.0 specification: no load 110 rpm at 4.8 V, 100 mA, 5 mA at rest, 550 mA stalled
// (4-1…4-5); pulse 700–2300 µs, stop at 1500 ± 45 µs, clockwise from 1500 down to 700 (5-3…5-7).
import type { PinState } from "../types.ts";
import type { MotorDynamicsSpec } from "./dc-motor-dynamics.ts";
import type { MotorState } from "./dc-motor.ts";
import { type ServoWarning, servoFromPin } from "./servo.ts";

export const FS90R = { stopUs: 1500, deadUs: 45, minUs: 700, maxUs: 2300 } as const;
export const CONTINUOUS_SERVO: MotorDynamicsSpec = { freeRpm: 110, idleMa: 5, fullMa: 100, tauRunMs: 80, tauCoastMs: 120, tauBrakeMs: 60, stallMa: 550 };

export interface ContinuousServoState {
  /** What its shaft is asked for, as a motor's driver would say it. */
  readonly motor: MotorState;
  readonly pulseUs: number | null;
  readonly warning: ServoWarning | null;
}

export function continuousServoFromPin(state: PinState | undefined): ContinuousServoState {
  const { pulseUs, warning } = servoFromPin(state);
  const usable = pulseUs !== null && (warning === null || warning === "beyond-range");
  const off = usable ? pulseUs - FS90R.stopUs : 0;
  // A pulse past its range asks for no more than full speed.
  const speed = Math.abs(off) <= FS90R.deadUs ? 0 : Math.min(1, Math.abs(off) / (off < 0 ? FS90R.stopUs - FS90R.minUs : FS90R.maxUs - FS90R.stopUs));
  const dir = off < 0 ? 1 : -1;
  return {
    motor: {
      mode: speed === 0 ? "stop" : dir > 0 ? "cw" : "ccw",
      basis: "table",
      speed,
      rpm: speed === 0 ? 0 : Math.round(dir * speed * CONTINUOUS_SERVO.freeRpm),
      currentMa: Math.round(CONTINUOUS_SERVO.idleMa + speed * (CONTINUOUS_SERVO.fullMa - CONTINUOUS_SERVO.idleMa)),
    },
    pulseUs,
    // 700–2300 µs is this servo's own range: past a position servo's 1–2 ms is nothing strange.
    warning: warning === "beyond-range" ? null : warning,
  };
}
