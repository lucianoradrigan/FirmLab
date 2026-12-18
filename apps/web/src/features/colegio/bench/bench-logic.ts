// Etapa 24.2–24.3: the Colegio bench, without React. Which view each part gets (the LED, the button
// and the knob are drawn here; the other parts use the part pages' live views), what a guided step
// checks, and the project as the Projects engine draws it (diagram and 3D).
import type { PinState } from "@firmlab/sim-core";
import { passiveBuzzerFromPin, servoFromPin } from "@firmlab/sim-core/parts";
import type { ProjectState } from "@/domain/integration";

export const UNO = "arduino-uno-r3";

/** A part on the Uno: packs/components/<module>, and the engine's pin for each of its signals. */
export interface BenchPart {
  readonly id: string;
  readonly module: string;
  readonly pins: Readonly<Record<string, string>>;
  /** An LED's colour, as drawn. */
  readonly color?: "red" | "yellow" | "green";
}

export type BenchKind = "led" | "button" | "pot" | "part";
export const kindOf = (module: string): BenchKind =>
  module === "led" ? "led" : module === "button" ? "button" : module === "potentiometer" ? "pot" : "part";

/** What a guided step looks for while the project runs. A step without a check is ticked by hand. */
export type StepCheck =
  /** A line of the serial monitor that contains this text (any case). */
  | { readonly kind: "serial"; readonly text: string }
  /** A pin at this digital level. */
  | { readonly kind: "pin"; readonly pin: string; readonly level: 0 | 1 }
  /** An LED's brightness (PWM duty, 0…1) inside this range. */
  | { readonly kind: "brightness"; readonly pin: string; readonly min: number; readonly max: number }
  /** The servo's angle inside this range. */
  | { readonly kind: "servo"; readonly pin: string; readonly min: number; readonly max: number }
  /** The buzzer sounding at a frequency inside this range (Hz). */
  | { readonly kind: "tone"; readonly pin: string; readonly min: number; readonly max: number };

/** What the bench saw in this run: every serial line, and the pins now. */
export interface BenchSnapshot {
  readonly lines: readonly string[];
  readonly pins: ReadonlyMap<string, PinState>;
}

/** An LED's brightness, 0…1: on or off, or the PWM duty. */
export function brightnessOf(state: PinState | undefined): number {
  if (!state) return 0;
  if (state.kind === "digital") return state.level;
  if (state.kind === "pwm") return Math.max(0, Math.min(1, state.duty));
  return 0;
}

export function passes(check: StepCheck, snap: BenchSnapshot): boolean {
  switch (check.kind) {
    case "serial": {
      const want = check.text.toLowerCase();
      return snap.lines.some((line) => line.toLowerCase().includes(want));
    }
    case "pin": {
      const s = snap.pins.get(check.pin);
      return s?.kind === "digital" && s.level === check.level;
    }
    case "brightness": {
      const b = brightnessOf(snap.pins.get(check.pin));
      return b >= check.min && b <= check.max;
    }
    case "servo": {
      const angle = servoFromPin(snap.pins.get(check.pin)).angle;
      return angle !== null && angle >= check.min && angle <= check.max;
    }
    case "tone": {
      const { sounding, hz } = passiveBuzzerFromPin(snap.pins.get(check.pin));
      return sounding && hz !== null && hz >= check.min && hz <= check.max;
    }
  }
}

/**
 * The knob's voltage for a reading of 0…1023 on a 5 V Uno. (The engine takes exactly 0 or 1 on an
 * analog pin as a digital level: a reading that would give exactly 1 V is nudged.)
 */
export function knobVolts(reading: number): number {
  const v = (Math.max(0, Math.min(1023, reading)) / 1023) * 5;
  return v === 1 ? 1.001 : v;
}

/** The project as the Projects engine draws it: the Uno and its parts. */
export function projectStateOf(parts: readonly BenchPart[]): ProjectState {
  return {
    boards: [UNO],
    links: [],
    increments: [],
    parts: parts.map((p) => ({ id: p.id, module: p.module, board: UNO, pins: { ...p.pins } })),
  };
}
