// Etapa 23.2: the behaviour models of the parts read the pins as every engine reports them
// (avr8js, QEMU, Renode, the Pi's gpiozero): a digital level or a PWM with its frequency and duty.
import type { PinState } from "../types.ts";

/** The level a pin holds now: a PWM counts as high only at 100 % duty. Unknown is null. */
export function levelOf(state: PinState | undefined): 0 | 1 | null {
  if (!state) return null;
  if (state.kind === "digital") return state.level;
  if (state.kind === "pwm") return state.duty >= 1 ? 1 : state.duty <= 0 ? 0 : null;
  return null;
}

/** The fraction of time high: a level is 0 or 1, a PWM its duty. */
export function dutyOf(state: PinState | undefined): number {
  if (!state) return 0;
  if (state.kind === "digital") return state.level;
  if (state.kind === "pwm") return Math.max(0, Math.min(1, state.duty));
  return 0;
}

/** The width of each high pulse of a PWM, in µs (duty × period). */
export function pulseUs(state: PinState | undefined): number | null {
  if (!state || state.kind !== "pwm" || state.hz <= 0) return null;
  return (state.duty / state.hz) * 1e6;
}
