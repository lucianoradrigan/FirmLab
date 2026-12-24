// Línea T, T2c.5: the arithmetic of a control loop that the page needs: a reference PID (the one the
// lab's program writes, for the tests), and what a step response says about itself.

export interface PidGains {
  readonly kp: number;
  readonly ki: number;
  readonly kd: number;
}
export interface PidLimits {
  readonly min: number;
  readonly max: number;
  /** Keep adding to the integral while the output is already at its limit (the mistake of wind-up)? */
  readonly windup?: boolean;
}
export interface PidState {
  readonly integral: number;
  readonly last: number | null;
  readonly out: number;
  readonly saturated: boolean;
}
export const PID_START: PidState = { integral: 0, last: null, out: 0, saturated: false };

/** One step: the derivative is of the measurement, so a new set point does not kick the output. */
export function stepPid(s: PidState, target: number, measured: number, dt: number, g: PidGains, lim: PidLimits): PidState {
  const error = target - measured;
  const d = s.last === null ? 0 : (measured - s.last) / dt;
  const candidate = s.integral + g.ki * error * dt;
  const raw = g.kp * error + candidate - g.kd * d;
  const out = Math.max(lim.min, Math.min(lim.max, raw));
  const saturated = raw !== out;
  // without wind-up: the integral only grows while that helps the output come back
  const hold = !lim.windup && saturated && Math.sign(error) === Math.sign(raw - out);
  return { integral: hold ? s.integral : candidate, last: measured, out, saturated };
}

export interface Sample {
  readonly t: number;
  readonly value: number;
}
export interface StepMetrics {
  /** How far past the target it went, as a share of the step, %. */
  readonly overshootPct: number;
  /** From 10 % to 90 % of the step, or null if it never got there. */
  readonly riseS: number | null;
  /** When it came inside the band and stayed, or null. */
  readonly settleS: number | null;
  /** Target less the average of the last fifth of the samples. */
  readonly finalError: number;
}

/** Overshoot, rise and settling time (±`band` of the step) and final error of a response to a step. */
export function stepMetrics(samples: readonly Sample[], from: number, target: number, band = 0.05): StepMetrics | null {
  const first = samples[0];
  const step = target - from;
  if (!first || samples.length < 5 || step === 0) return null;
  const part = (v: number) => (v - from) / step;
  const at = (share: number) => samples.find((s) => part(s.value) >= share)?.t;
  const [t10, t90] = [at(0.1), at(0.9)];
  let settle: number | null = null;
  for (const s of samples) {
    if (Math.abs(part(s.value) - 1) > band) settle = null;
    else settle ??= s.t;
  }
  const tail = samples.slice(-Math.max(1, Math.ceil(samples.length / 5)));
  return {
    overshootPct: Math.max(0, Math.max(...samples.map((s) => part(s.value))) - 1) * 100,
    riseS: t10 !== undefined && t90 !== undefined ? t90 - t10 : null,
    settleS: settle === null ? null : settle - first.t,
    finalError: target - tail.reduce((a, s) => a + s.value, 0) / tail.length,
  };
}
