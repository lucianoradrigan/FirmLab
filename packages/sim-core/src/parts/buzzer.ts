// Etapa 23.2: buzzers. An active one has its own oscillator: it sounds at its fixed tone while its
// input is high. A passive one sounds at the frequency of the square wave it gets, and is silent on
// a steady level. The fixed tone of the active one is illustrative (indicators are often 2–4 kHz).
import type { PinState } from "../types.ts";
import { levelOf } from "./pins.ts";

export const ACTIVE_TONE_HZ = 2300;
/** What a person hears, about. */
const AUDIBLE = { min: 20, max: 20_000 } as const;

export interface BuzzerState {
  readonly sounding: boolean;
  /** The tone, Hz; null when silent. */
  readonly hz: number | null;
  /** Active buzzer on a PWM: it sounds in bursts. Passive one out of the audible range. */
  readonly note: "bursts" | "inaudible" | null;
}

export function activeBuzzerFromPin(state: PinState | undefined): BuzzerState {
  if (state?.kind === "pwm" && state.duty > 0 && state.duty < 1) return { sounding: true, hz: ACTIVE_TONE_HZ, note: "bursts" };
  const on = levelOf(state) === 1;
  return { sounding: on, hz: on ? ACTIVE_TONE_HZ : null, note: null };
}

export function passiveBuzzerFromPin(state: PinState | undefined): BuzzerState {
  if (state?.kind !== "pwm" || state.duty <= 0 || state.duty >= 1) return { sounding: false, hz: null, note: null };
  const audible = state.hz >= AUDIBLE.min && state.hz <= AUDIBLE.max;
  return { sounding: audible, hz: state.hz, note: audible ? null : "inaudible" };
}
