// Etapa 23.2: one channel of a TB6612FNG with a small DC motor. The driver's truth table (Toshiba
// TB6612FNG, H-SW Control Function, page 4): IN1/IN2 = H/L turns CW, L/H CCW, H/H short brake,
// L/L stop (outputs off); PWM low = short brake; STBY low = standby (everything off). The motor's
// speed follows the PWM duty. The speed and current figures are illustrative (a small 6 V gear
// motor without load), not a measurement.
import type { PinState } from "../types.ts";
import { dutyOf, levelOf } from "./pins.ts";

export type MotorMode = "cw" | "ccw" | "brake" | "stop" | "standby" | "unknown";

export interface MotorSpec {
  /** Turns per minute at full duty, without load. */
  readonly freeRpm: number;
  /** Current with the motor still and with it at full speed, without load, mA (illustrative). */
  readonly idleMa: number;
  readonly fullMa: number;
}

export const SMALL_GEAR_MOTOR: MotorSpec = { freeRpm: 200, idleMa: 0, fullMa: 150 };

export interface MotorState {
  readonly mode: MotorMode;
  /** 0…1 of full speed. */
  readonly speed: number;
  /** Signed: positive CW, negative CCW. */
  readonly rpm: number;
  readonly currentMa: number;
}

export interface MotorPins {
  readonly in1?: PinState;
  readonly in2?: PinState;
  readonly pwm?: PinState;
  /** Unwired STBY counts as high (the student tied it to VCC). */
  readonly stby?: PinState;
}

export function motorFromPins(p: MotorPins, spec: MotorSpec = SMALL_GEAR_MOTOR): MotorState {
  const still = (mode: MotorMode): MotorState => ({ mode, speed: 0, rpm: 0, currentMa: spec.idleMa });
  const stby = p.stby === undefined ? 1 : levelOf(p.stby);
  if (stby === 0) return still("standby");
  const in1 = levelOf(p.in1);
  const in2 = levelOf(p.in2);
  if (in1 === null || in2 === null || stby === null) return still("unknown");
  if (in1 === 0 && in2 === 0) return still("stop");
  if (in1 === 1 && in2 === 1) return still("brake");
  const duty = dutyOf(p.pwm);
  if (duty <= 0) return still("brake");
  const sign = in1 === 1 ? 1 : -1;
  return {
    mode: sign > 0 ? "cw" : "ccw",
    speed: duty,
    rpm: Math.round(sign * duty * spec.freeRpm),
    currentMa: Math.round(spec.idleMa + duty * (spec.fullMa - spec.idleMa)),
  };
}
