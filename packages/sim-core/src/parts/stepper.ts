// Línea T, T2b.4: a 28BYJ-48 geared stepper behind a ULN2003 board. The four inputs switch its coils
// A, B, C and D; the rotor goes to where they pull. It runs inside the engine (devices.ts): the pins
// get to the page every 50 ms, and at that pace steps would be lost.
//
// Figures. Stride angle 5.625°/64 and «Speed variation ratio 1/64», 5 V, 50 Ω per phase, idle
// pull-in frequency over 600 Hz and pull-out over 1000 Hz (at 5 V): Kiatronics, 28BYJ-48 data sheet.
// The gearbox is not exactly 1:64: with 31/10 · 26/9 · 22/11 · 32/9 teeth it is 63.68395 (the figure
// of whoever opened one; «por verificar» with the part itself), so a turn is about 4076 half steps
// and asking for 4096 overshoots by 1.8°. The speed it can follow is «ilustrativo»: a little over the
// sheet's 1000 Hz, which is the least it promises.

/** Half steps of the rotor in one turn of the rotor. */
export const ROTOR_HALF_STEPS = 64;
export const GEAR_IDEAL = 64;
export const GEAR_REAL = 63.68395;
/** The fastest it follows, half steps per second. */
export const MAX_HALF_STEPS_PER_S = 1100;

export type StepperGear = "real" | "ideal";
export const halfStepsPerTurn = (gear: StepperGear): number => ROTOR_HALF_STEPS * (gear === "real" ? GEAR_REAL : GEAR_IDEAL);
/** The output shaft's angle, in degrees, after so many half steps. */
export const stepperDegrees = (halfSteps: number, gear: StepperGear = "real"): number => (halfSteps * 360) / halfStepsPerTurn(gear);

/** Coils on, as bits: A = 1, B = 2, C = 4, D = 8. */
export type Coils = number;

/**
 * Where the coils pull the rotor, in half steps (0…7), or null when they pull nowhere: all off, or a
 * pair that faces each other (A with C, B with D) cancelling out.
 */
export function pullOf(coils: Coils): number | null {
  const x = (coils & 1 ? 1 : 0) - (coils & 4 ? 1 : 0);
  const y = (coils & 2 ? 1 : 0) - (coils & 8 ? 1 : 0);
  if (x === 0 && y === 0) return null;
  // A alone is 0, A and B 1, B alone 2… D and A 7.
  return (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8;
}

/** The shortest way from one pull to another, −3…4 half steps; 4 is «either way». */
const wayTo = (from: number, to: number): number => {
  const d = (((to - from) % 8) + 8) % 8;
  return d > 4 ? d - 8 : d;
};
const mod8 = (n: number) => ((n % 8) + 8) % 8;

export type StepperProblem = "" | "fast" | "order";

export interface StepperState {
  /** Where the rotor is, in half steps from where it started: positive in the order IN1 → IN4. */
  readonly half: number;
  /** Where the program has asked it to be. */
  readonly asked: number;
  /** Half steps asked for and not made. */
  readonly lost: number;
  readonly coils: Coils;
  readonly problem: StepperProblem;
  /** Half steps per second it is turning at, with its sign. */
  readonly rate: number;
}

/** The last pulls looked at to tell a sequence out of order from a change of direction. */
const WINDOW = 8;
/** Without a step for this long, it is still (ms). */
const STILL_MS = 120;

/** The rotor: `set` with every settled change of the coils, at its instant in milliseconds. */
export class StepperRotor {
  #half = 0;
  #asked = 0;
  #coils: Coils = 0;
  /** The pull the count starts from: the first one found (the rotor is taken to be there). */
  #zero: number | null = null;
  #lastPull = 0;
  #lastAt = -Infinity;
  #rate = 0;
  #recent: { bad: boolean; fast: boolean }[] = [];

  set(coils: Coils, atMs: number): void {
    if (coils === this.#coils) return;
    this.#coils = coils;
    if (coils === 0) return;
    const pull = pullOf(coils);
    if (pull === null) return this.#note(true, false);
    if (this.#zero === null) {
      this.#zero = pull;
      this.#lastPull = pull;
      this.#lastAt = atMs;
      return;
    }
    const step = wayTo(this.#lastPull, pull);
    const dt = atMs - this.#lastAt;
    this.#lastPull = pull;
    this.#lastAt = atMs;
    if (step === 0) return;
    // Straight across, it may go either way: it shakes and stays.
    if (step === 4) return this.#note(true, false);
    this.#asked += step;
    // Too soon after the last one: the rotor has not got there, and slips.
    const fast = Math.abs(step) / Math.max(dt, 1e-6) > MAX_HALF_STEPS_PER_S / 1000;
    this.#note(Math.abs(step) === 3, fast);
    if (fast) {
      this.#rate = 0;
      return;
    }
    const go = wayTo(mod8(this.#zero + this.#half), pull);
    if (go === 4) return;
    this.#half += go;
    this.#rate = go / (dt / 1000);
  }

  #note(bad: boolean, fast: boolean): void {
    this.#recent.push({ bad, fast });
    if (this.#recent.length > WINDOW) this.#recent.shift();
  }

  /** Its state at an instant: still when no step has come for a while. */
  at(ms: number): StepperState {
    const count = (k: "bad" | "fast") => this.#recent.filter((r) => r[k]).length;
    return {
      half: this.#half,
      asked: this.#asked,
      lost: Math.abs(this.#asked - this.#half),
      coils: this.#coils,
      problem: count("bad") >= 2 ? "order" : count("fast") >= 2 ? "fast" : "",
      rate: ms - this.#lastAt > STILL_MS ? 0 : Math.round(this.#rate),
    };
  }
}

/** Output shaft turns per minute, signed. */
export const stepperRpm = (rate: number, gear: StepperGear = "real"): number => (rate * 60) / halfStepsPerTurn(gear);
