// Etapa 23.2: one channel of a TB6612FNG with a small DC motor. The driver's truth table (Toshiba
// TB6612FNG, H-SW Control Function, page 4): IN1/IN2 = H/L turns CW, L/H CCW, H/H short brake,
// L/L stop (outputs off); PWM low = short brake; STBY low = standby (everything off). The motor's
// speed follows the PWM duty.
//
// Línea T, T0.5: a PWM on IN1 or IN2 alternates between two rows of that table. With the other pin
// low, driving and stop (coasting); with the other pin high, driving and short brake. Averaged over
// a period, the drive is the difference of the two duties, whatever their phase: CW counts the time
// IN1 is high and IN2 is not, CCW the opposite, and the time both are high cancels out. That the
// speed is proportional to that average is a simplification (coasting and braking differ in a real
// motor), and with a PWM on PWMA as well the two are taken as independent.
//
// The speed and current figures are illustrative (a small 6 V gear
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

/**
 * Where the state comes from: the truth table as it is, or a PWM on a direction pin that alternates
 * between driving and coasting, driving and braking, or (a PWM on both) all of its rows.
 */
export type MotorBasis = "table" | "in-pwm-coast" | "in-pwm-brake" | "in-pwm-both";

export interface MotorState {
  readonly mode: MotorMode;
  readonly basis: MotorBasis;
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
  /**
   * Unwired STBY counts as high (the student tied it to VCC). Línea T, T2: wired to a pin the
   * program never drives, "floating", it is low: the driver has a 200 kΩ pull-down (page 2).
   */
  readonly stby?: PinState | "floating";
}

export function motorFromPins(p: MotorPins, spec: MotorSpec = SMALL_GEAR_MOTOR): MotorState {
  const still = (mode: MotorMode, basis: MotorBasis = "table"): MotorState => ({ mode, basis, speed: 0, rpm: 0, currentMa: spec.idleMa });
  const stby = p.stby === undefined ? 1 : p.stby === "floating" ? 0 : levelOf(p.stby);
  if (stby === 0) return still("standby");
  if (!isDrive(p.in1) || !isDrive(p.in2) || stby === null) return still("unknown");
  const in1 = levelOf(p.in1);
  const in2 = levelOf(p.in2);
  if (in1 === 0 && in2 === 0) return still("stop");
  if (in1 === 1 && in2 === 1) return still("brake");
  const pwm = dutyOf(p.pwm);
  if (pwm <= 0) return still("brake");
  const other = in1 ?? in2;
  const basis: MotorBasis = in1 !== null && in2 !== null ? "table" : other === null ? "in-pwm-both" : other === 0 ? "in-pwm-coast" : "in-pwm-brake";
  const drive = dutyOf(p.in1) - dutyOf(p.in2);
  if (drive === 0) return still("stop", basis);
  const speed = Math.abs(drive) * pwm;
  return {
    mode: drive > 0 ? "cw" : "ccw",
    basis,
    speed,
    rpm: Math.round(Math.sign(drive) * speed * spec.freeRpm),
    currentMa: Math.round(spec.idleMa + speed * (spec.fullMa - spec.idleMa)),
  };
}

/** A level or a PWM: something that drives a logic input. */
const isDrive = (s: PinState | undefined): boolean => s?.kind === "digital" || s?.kind === "pwm";
