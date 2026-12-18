// Etapa 23.2: a hobby servo (SG90 class). The pulse width sets the angle: 1 ms at one end, 1.5 ms
// at the centre, 2 ms at the other, in a frame of about 20 ms (50 Hz). Those are the usual hobby
// servo figures; the part's own sheet is «por verificar» (packs/components/servo).
import type { PinState } from "../types.ts";
import { pulseUs } from "./pins.ts";

export interface ServoSpec {
  /** Pulse for 0° and for `degrees`, µs. */
  readonly minUs: number;
  readonly maxUs: number;
  readonly degrees: number;
  /** Many servos still move a little beyond min/max: pulses inside this range are clamped, not ignored. */
  readonly acceptMinUs: number;
  readonly acceptMaxUs: number;
  /** The frame rate it expects, Hz, and how far it may stray. */
  readonly hz: number;
  readonly hzTolerance: number;
}

export const SG90: ServoSpec = { minUs: 1000, maxUs: 2000, degrees: 180, acceptMinUs: 500, acceptMaxUs: 2500, hz: 50, hzTolerance: 10 };

export type ServoWarning = "no-signal" | "not-pwm" | "frame" | "beyond-range" | "ignored";

export interface ServoState {
  /** The arm's angle, 0…degrees; null before the first valid pulse. */
  readonly angle: number | null;
  readonly pulseUs: number | null;
  readonly hz: number | null;
  readonly warning: ServoWarning | null;
}

/**
 * What the servo does with what the pin shows. Without a valid pulse it holds its last angle
 * (`last`), as a real servo does when the signal stops.
 */
export function servoFromPin(state: PinState | undefined, last: number | null = null, spec: ServoSpec = SG90): ServoState {
  if (!state) return { angle: last, pulseUs: null, hz: null, warning: "no-signal" };
  if (state.kind !== "pwm") return { angle: last, pulseUs: null, hz: null, warning: state.kind === "digital" ? "not-pwm" : "no-signal" };
  const us = pulseUs(state) ?? 0;
  // A frame far from 50 Hz (analogWrite's 490 Hz, say) is not a servo signal: the servo jitters or
  // overheats; the model holds its last angle and says why.
  if (Math.abs(state.hz - spec.hz) > spec.hzTolerance) return { angle: last, pulseUs: Math.round(us), hz: state.hz, warning: "frame" };
  if (us < spec.acceptMinUs || us > spec.acceptMaxUs) return { angle: last, pulseUs: us, hz: state.hz, warning: "ignored" };
  const clamped = Math.max(spec.minUs, Math.min(spec.maxUs, us));
  const angle = ((clamped - spec.minUs) / (spec.maxUs - spec.minUs)) * spec.degrees;
  const warning: ServoWarning | null = us < spec.minUs || us > spec.maxUs ? "beyond-range" : null;
  return { angle: Math.round(angle * 10) / 10, pulseUs: Math.round(us), hz: state.hz, warning };
}
