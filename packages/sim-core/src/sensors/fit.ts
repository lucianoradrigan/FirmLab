// Etapa 17.6: fitting a sensor model to a capture, in the browser, with no ML library: the
// parameters of ruido-deriva (mean, noise SD, AR(1), random walk), of respuesta (gain and time
// constant by least squares) and of tabla (averaged points); the part of the capture held out to
// validate it; and the metrics of the contract (§5.5) with a verdict.

import { type ModelSpec, type NoiseSpec, type ResponseSpec, responseAt, SensorModelEngine } from "./model-engine.ts";
import { allanDeviation, errors, lag1, mean, standardDeviation } from "./stats.ts";

/** Which samples fit the model and which validate it. */
export interface Holdout {
  readonly fit: readonly number[];
  readonly check: readonly number[];
}

/**
 * The samples held out. Noise is checked on the capture's last part (`fraction`), unseen in time;
 * a response or a table, deterministic, on every k-th sample spread over the whole capture, so the
 * check covers the event or the input's whole range.
 */
export function holdout(n: number, kind: "time" | "spread", fraction = 0.3): Holdout {
  const fit: number[] = [];
  const check: number[] = [];
  if (kind === "time") {
    const k = Math.max(1, Math.min(n - 1, Math.round(n * (1 - fraction))));
    for (let i = 0; i < n; i++) (i < k ? fit : check).push(i);
  } else {
    const every = Math.max(2, Math.round(1 / fraction));
    for (let i = 0; i < n; i++) (i % every === every - 1 ? check : fit).push(i);
  }
  return { fit, check };
}

const pick = (xs: readonly number[], idx: readonly number[]): number[] => idx.map((i) => xs[i] ?? 0);

/** The sample rate of a time column: the median interval, inverted. */
export function rateOf(t: readonly number[]): number {
  const d: number[] = [];
  for (let i = 1; i < t.length; i++) d.push((t[i] ?? 0) - (t[i - 1] ?? 0));
  d.sort((a, b) => a - b);
  const mid = d[Math.floor(d.length / 2)] ?? 0;
  return mid > 0 ? 1 / mid : 0;
}

/**
 * ruido-deriva from a still capture. Works on first differences, which a slow drift barely
 * touches: for an AR(1) of SD s and correlation φ, var(Δ) = 2s²(1 − φ) and the differences'
 * lag-1 correlation is (φ − 1)/2. The random walk is what the Allan deviation at a long τ has
 * beyond that noise (σ²(τ) ≈ s²·(1+φ)/(1−φ)/(τ·f) + q²τ/3). sesgo is 0: a capture alone does not
 * know the true value; the base is the student's.
 */
export function fitNoise(y: readonly number[], rateHz: number): NoiseSpec & { readonly media: number } {
  const diffs: number[] = [];
  for (let i = 1; i < y.length; i++) diffs.push((y[i] ?? 0) - (y[i - 1] ?? 0));
  const phi = Math.min(0.995, Math.max(0, 1 + 2 * lag1(diffs)));
  const sdDiff = standardDeviation(diffs);
  const sd = sdDiff / Math.sqrt(2 * (1 - phi));
  const duration = y.length / rateHz;
  const tau = duration / 6;
  let walk = 0;
  if (tau * rateHz >= 2) {
    const allan = allanDeviation(y, rateHz, tau);
    const white = (sd * sd * (1 + phi)) / (1 - phi) / (tau * rateHz);
    if (Number.isFinite(allan)) walk = Math.sqrt(Math.max(0, (3 * (allan * allan - white)) / tau));
  }
  return { media: mean(y), sesgo: 0, ruido_blanco_sd: sd, ar1_phi: phi, paseo_aleatorio_sd: walk };
}

/**
 * When a response starts: the first sample further from the starting level (the first tenth of
 * the capture) than four times its noise, or 5 % of the whole swing.
 */
export function responseStart(t: readonly number[], y: readonly number[]): { start: number; base: number } {
  const head = y.slice(0, Math.max(3, Math.floor(y.length / 10)));
  const base = mean(head);
  const sd = standardDeviation(head);
  const swing = Math.max(...y) - Math.min(...y);
  const limit = Math.max(4 * sd, 0.05 * swing);
  const i = y.findIndex((v) => Math.abs(v - base) > limit);
  return { start: t[Math.max(0, i - 1)] ?? t[0] ?? 0, base };
}

/**
 * respuesta (primer-orden) by least squares: for each time constant and stimulus length on a
 * grid, the best gain is linear (Σ r·(y − base) / Σ r²); the pair with the least squared error
 * wins. The event is where the response starts; `retardo_s` is 0.
 */
export function fitResponse(t: readonly number[], y: readonly number[]): { base: number; start: number; params: ResponseSpec } {
  const { start, base } = responseStart(t, y);
  const end = t[t.length - 1] ?? start;
  const span = Math.max(end - start, 1e-3);
  const dt = span / Math.max(1, t.length);
  const taus = Array.from({ length: 40 }, (_, i) => Math.max(dt, 0.02) * (span / Math.max(dt, 0.02)) ** (i / 39));
  const durations: (number | undefined)[] = [undefined, ...Array.from({ length: 30 }, (_, i) => (span * (i + 1)) / 31)];
  let best = { err: Infinity, params: { forma: "primer-orden", ganancia: 0, tau_s: 1 } as ResponseSpec };
  for (const tau of taus)
    for (const duracion of durations) {
      const shape: ResponseSpec = { forma: "primer-orden", ganancia: 1, tau_s: tau, ...(duracion === undefined ? {} : { duracion_s: duracion }) };
      let num = 0;
      let den = 0;
      const r = t.map((x) => responseAt(shape, x - start));
      r.forEach((v, i) => {
        num += v * ((y[i] ?? 0) - base);
        den += v * v;
      });
      if (den <= 0) continue;
      const g = num / den;
      let err = 0;
      r.forEach((v, i) => {
        err += ((y[i] ?? 0) - base - g * v) ** 2;
      });
      if (err < best.err) best = { err, params: { ...shape, ganancia: g } };
    }
  const round = (x: number) => Number(x.toPrecision(4));
  const p = best.params;
  return {
    base,
    start,
    params: { forma: "primer-orden", ganancia: round(p.ganancia), tau_s: round(p.tau_s), ...(p.duracion_s === undefined ? {} : { duracion_s: round(p.duracion_s) }) },
  };
}

/** tabla: the output averaged in `bins` equal slices of the input; empty slices are left out. */
export function fitTable(x: readonly number[], y: readonly number[], bins = 12): number[][] {
  const lo = Math.min(...x);
  const hi = Math.max(...x);
  const width = (hi - lo) / bins || 1;
  const sum = new Array<number>(bins).fill(0);
  const sumX = new Array<number>(bins).fill(0);
  const count = new Array<number>(bins).fill(0);
  x.forEach((v, i) => {
    const b = Math.min(bins - 1, Math.floor((v - lo) / width));
    sum[b] = (sum[b] ?? 0) + (y[i] ?? 0);
    sumX[b] = (sumX[b] ?? 0) + v;
    count[b] = (count[b] ?? 0) + 1;
  });
  const out: number[][] = [];
  for (let b = 0; b < bins; b++) {
    const c = count[b] ?? 0;
    if (c > 0) out.push([Number(((sumX[b] ?? 0) / c).toPrecision(5)), Number(((sum[b] ?? 0) / c).toPrecision(6))]);
  }
  return out;
}

/** The shortest held-out part, in seconds, whose Allan deviation at 1 s is judged. */
export const ALLAN_MIN_S = 30;

export interface MagnitudeMetrics {
  readonly error_medio: number;
  readonly rmse: number;
  readonly razon_sd?: number;
  readonly razon_allan_1s?: number;
  /** The held-out data's SD, which D2 measures error_medio against (Etapa 20.8). */
  readonly sd_real?: number;
}

/** The contract's metrics of one magnitude (§5.5): the model against the held-out samples. */
export function metricsOf(measured: readonly number[], modelled: readonly number[], rateHz: number): MagnitudeMetrics {
  const { meanError, rmse } = errors(measured, modelled);
  const sdM = standardDeviation(measured);
  const out: { error_medio: number; rmse: number; razon_sd?: number; razon_allan_1s?: number } = {
    error_medio: Number(meanError.toPrecision(4)),
    rmse: Number(rmse.toPrecision(4)),
  };
  if (sdM > 0) out.razon_sd = Number((standardDeviation(modelled) / sdM).toPrecision(3));
  // The Allan deviation at 1 s needs many seconds to settle: below 30 s it varies by ±30 % between
  // two runs of the same noise, so it is left out rather than misjudge the model.
  if (measured.length >= ALLAN_MIN_S * rateHz) {
    const a = allanDeviation(measured, rateHz, 1);
    const b = allanDeviation(modelled, rateHz, 1);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0) out.razon_allan_1s = Number((b / a).toPrecision(3));
  }
  return out;
}

export type Verdict = "bueno" | "aceptable" | "pobre";

/**
 * A provisional verdict, until the bench's report fixes the criterion (contract §5.5). Noise is
 * judged by its statistics (two noises never match sample by sample): SD and Allan ratios within
 * 0.8–1.25 are good, within 0.6–1.6 acceptable. A response or a table is judged sample by sample:
 * an RMSE up to 30 % of the measured SD (or of its swing) is good, up to 60 % acceptable.
 */
export function verdictOf(kind: ModelSpec["tipo"], m: MagnitudeMetrics, measured: readonly number[]): Verdict {
  const within = (r: number | undefined, lo: number, hi: number) => r === undefined || (r >= lo && r <= hi);
  if (kind === "ruido-deriva" || kind === "reproduccion") {
    if (within(m.razon_sd, 0.8, 1.25) && within(m.razon_allan_1s, 0.8, 1.25)) return "bueno";
    if (within(m.razon_sd, 0.6, 1.6) && within(m.razon_allan_1s, 0.6, 1.6)) return "aceptable";
    return "pobre";
  }
  const scale = Math.max(standardDeviation(measured), (Math.max(...measured) - Math.min(...measured)) / 4, 1e-12);
  const r = m.rmse / scale;
  return r <= 0.3 ? "bueno" : r <= 0.6 ? "aceptable" : "pobre";
}

/** The worst verdict of several magnitudes. */
export const worstVerdict = (vs: readonly Verdict[]): Verdict => (vs.includes("pobre") ? "pobre" : vs.includes("aceptable") ? "aceptable" : "bueno");

/**
 * What a fitted model gives at the held-out times, run through the same engine the labs use:
 * noise from `seed` at the measured mean, a response triggered at its start, a table at each
 * sample's input.
 */
export function predict(
  model: ModelSpec,
  t: readonly number[],
  options: { readonly base?: Readonly<Record<string, number>>; readonly start?: number; readonly input?: readonly number[]; readonly seed?: number },
): Record<string, number[]> {
  const engine = new SensorModelEngine(model, { seed: options.seed ?? 1 });
  if (options.base) engine.setBase(options.base);
  const t0 = t[0] ?? 0;
  const out: Record<string, number[]> = Object.fromEntries(model.magnitudes.map((m) => [m.nombre, [] as number[]]));
  let triggered = options.start === undefined;
  t.forEach((ti, i) => {
    if (model.tipo === "tabla") engine.setInput(options.input?.[i] ?? 0);
    if (!triggered && options.start !== undefined && ti >= options.start) {
      engine.sample(options.start - t0);
      engine.trigger();
      triggered = true;
    }
    const values = engine.sample(ti - t0).values;
    for (const m of model.magnitudes) out[m.nombre]?.push(values[m.nombre] ?? 0);
  });
  return out;
}

export { pick };
