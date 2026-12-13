// Etapa 17.3: a seeded random generator (every model's randomness is repeatable, contract §5.4)
// and the statistics a model is judged by (contract §5.5): mean error, RMSE, standard deviation
// and Allan deviation. Shared by the engine's tests and the browser's model wizard (17.6).

/** mulberry32: a small, fast 32-bit generator; the same seed gives the same sequence everywhere. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal samples from a uniform generator (Box–Muller, both values used). */
export function seededGaussian(seed: number): () => number {
  const uniform = seededRandom(seed);
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    const u = Math.max(uniform(), Number.MIN_VALUE);
    const v = uniform();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
}

export function mean(xs: readonly number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** Sample standard deviation (n − 1). */
export function standardDeviation(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Lag-1 autocorrelation: the AR(1) φ of a series without its mean. */
export function lag1(xs: readonly number[]): number {
  const m = mean(xs);
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    const d = (xs[i] ?? 0) - m;
    den += d * d;
    if (i > 0) num += d * ((xs[i - 1] ?? 0) - m);
  }
  return den > 0 ? num / den : 0;
}

/**
 * Overlapping Allan deviation at τ = n samples / rate: half the mean square of the difference
 * between consecutive τ-averages, square-rooted. NaN when the series is shorter than 2τ.
 */
export function allanDeviation(xs: readonly number[], rateHz: number, tauS: number): number {
  const n = Math.max(1, Math.round(tauS * rateHz));
  if (xs.length < 2 * n + 1) return Number.NaN;
  const cum = [0];
  for (const x of xs) cum.push((cum[cum.length - 1] ?? 0) + x);
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 2 * n <= xs.length; i++) {
    const a = ((cum[i + n] ?? 0) - (cum[i] ?? 0)) / n;
    const b = ((cum[i + 2 * n] ?? 0) - (cum[i + n] ?? 0)) / n;
    sum += (b - a) ** 2;
    count++;
  }
  return Math.sqrt(sum / (2 * count));
}

/** Mean error and RMSE of a model against what was measured, sample by sample. */
export function errors(measured: readonly number[], modelled: readonly number[]): { meanError: number; rmse: number } {
  const n = Math.min(measured.length, modelled.length);
  if (!n) return { meanError: 0, rmse: 0 };
  let e = 0;
  let e2 = 0;
  for (let i = 0; i < n; i++) {
    const d = (modelled[i] ?? 0) - (measured[i] ?? 0);
    e += d;
    e2 += d * d;
  }
  return { meanError: e / n, rmse: Math.sqrt(e2 / n) };
}
