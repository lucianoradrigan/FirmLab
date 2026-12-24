// Guided labs, one step at a time (Etapa 13.5): pure data and rules, no React. A lesson may carry
// `guided` steps (goal, what to do, what to expect, how it is checked, hints, why); a lesson
// without them is shown with the same model, built from its plain `steps` (the action only:
// nothing is invented for it).
import type { Rich } from "./lesson";

/** How a step is checked: by the emulator's serial output, or by the student. */
export type StepCheck =
  | {
      readonly kind: "serial";
      /** A regular expression the serial monitor must match (searched, case-sensitive). */
      readonly pattern: string;
      /**
       * Etapa 18.6: the run must have used these sensor times (the lab's switch), so a driver
       * that only works without waits does not pass a step about waiting.
       */
      readonly timing?: "real";
    }
  | {
      readonly kind: "state";
      /** Línea T, T6: a regular expression over what the simulation says of itself (domain/facts.ts). */
      readonly pattern: string;
    }
  | { readonly kind: "manual" };

/** A check the page does by itself. */
export const isAutomatic = (check: StepCheck): check is Exclude<StepCheck, { readonly kind: "manual" }> => check.kind !== "manual";

export interface GuidedStep {
  /** Stable within its lesson: names the step in translations. */
  readonly id: string;
  /** What you will achieve, in one sentence. */
  readonly goal: Rich;
  /** The concrete action: wire, write or change code, build, open the monitor. */
  readonly do: Rich;
  /** What should happen: serial output, an LED, a value. */
  readonly expect: Rich;
  readonly check: StepCheck;
  /** Progressive hints, gentlest first; none gives the whole answer. */
  readonly hints: readonly Rich[];
  /** Why it works, briefly. */
  readonly why: Rich;
  /** Where to read more: a route of the guide (theory, datasheet, board page). */
  readonly link?: { readonly to: string; readonly label: Rich };
  /** The code change of this step, as a short diff against the previous step. */
  readonly diff?: string;
  /**
   * Etapa 17.4: the sensor model this step runs on (packs/components/<sensor>/models/<id>), and
   * the seed of its noise, so the automatic check sees the same data every time.
   */
  readonly sensorModel?: { readonly model: string; readonly seed?: number };
}

/** The lesson's steps in the guided model: its own, or its plain steps as manual actions. */
export function guidedSteps(lesson: {
  readonly id: string;
  readonly guided?: readonly GuidedStep[];
  readonly steps: readonly Rich[];
}): readonly GuidedStep[] {
  if (lesson.guided?.length) return lesson.guided;
  return lesson.steps.map((step, i) => ({
    id: `${lesson.id}-${i + 1}`,
    goal: "",
    do: step,
    expect: "",
    check: { kind: "manual" },
    hints: [],
    why: "",
  }));
}

/** A lesson whose steps were written for the guided model (not adapted from plain steps). */
export const isFullyGuided = (lesson: { readonly guided?: readonly GuidedStep[] }): boolean =>
  Boolean(lesson.guided?.length);

/** What the checks can see: the last lines of the emulator's serial monitor, and its sensor times. */
export interface Observed {
  readonly serial: string;
  /** Etapa 18.6: "real" or "ideal" while a sensor lab is on screen; "" otherwise. */
  readonly timing?: string;
  /** Línea T, T6: the simulation's facts, one line per view (domain/facts.ts). */
  readonly facts?: string;
}

/** Whether an automatic check passes on what is on screen now. Manual checks never pass alone. */
export function checkPasses(check: StepCheck, seen: Observed): boolean {
  if (check.kind === "manual") return false;
  if (check.kind === "serial" && check.timing && seen.timing !== check.timing) return false;
  try {
    return new RegExp(check.pattern).test(check.kind === "state" ? (seen.facts ?? "") : seen.serial);
  } catch {
    return false;
  }
}

/** "Next" opens when the step passed its check, automatically or ticked by hand. */
export const canGoNext = (passed: boolean, ticked: boolean): boolean => passed || ticked;

/** Where to resume: the first step not yet done, else the last one. */
export function resumeAt(count: number, done: (index: number) => boolean): number {
  for (let i = 0; i < count; i++) if (!done(i)) return i;
  return Math.max(count - 1, 0);
}

/** The hints shown after `asked` requests: one more each time, never past the last. */
export const hintsShown = (step: GuidedStep, asked: number): readonly Rich[] =>
  step.hints.slice(0, Math.max(0, Math.min(asked, step.hints.length)));
