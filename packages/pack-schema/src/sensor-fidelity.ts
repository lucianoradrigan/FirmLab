import * as z from "zod/mini";

// Etapa 18.2 (contract v2): how a sensor model is judged against the real chip. Two files and one
// rule, the same for every model:
// - timing/<chip>.json: the times a real chip takes for each step (a reset, a measurement, the
//   data-ready period), measured by the project's (private) test bench;
// - the verdict (decision D2): conversion with the chip's calibration, statistical models and timing.

const Text = z.string().check(z.minLength(1));
const Id = z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/));
const StepId = z.string().check(z.regex(/^[a-z][a-z0-9_]*$/));
const Author = z.string().check(z.minLength(1), z.regex(/^[^@]+$/));
const Ms = z.number().check(z.gte(0), z.refine(Number.isFinite));

/** What the step was measured under: the bus speed always; the rest when it matters. */
export const TimingConditionsSchema = z.strictObject({
  bus_hz: z.int().check(z.positive()),
  odr_hz: z.optional(z.number().check(z.positive())),
  calefactor_c: z.optional(z.number().check(z.gte(0))),
  calefactor_ms: z.optional(z.number().check(z.gte(0))),
  /** Oversampling, power mode or any other setting, as text. */
  config: z.optional(Text),
});

export const TimingStepSchema = z
  .strictObject({
    /** reset_a_respuesta, subida_config, primer_dato_acc, periodo_drdy, medicion_forzada_con_calentador… */
    id: StepId,
    que: Text,
    mediana_ms: Ms,
    p10_ms: Ms,
    p90_ms: Ms,
    min_ms: z.optional(Ms),
    max_ms: z.optional(Ms),
    n: z.int().check(z.positive()),
    condiciones: TimingConditionsSchema,
    /** The chip does not acknowledge its address while the step lasts (after a reset). */
    nack: z.boolean(),
    /** How many polls failed with NACK while the step lasted. */
    lecturas_sin_ack: z.optional(z.strictObject({ min: z.int().check(z.gte(0)), max: z.int().check(z.gte(0)) })),
    /** The data-ready flag goes back to 0 when the data is read (a period step). */
    borra_al_leer: z.boolean(),
    notas: z.optional(Text),
  })
  .check(z.refine((s) => s.p10_ms <= s.mediana_ms && s.mediana_ms <= s.p90_ms, "p10_ms ≤ mediana_ms ≤ p90_ms"));
export type TimingStep = z.infer<typeof TimingStepSchema>;

export const SensorTimingSchema = z
  .strictObject({
    $schema: z.optional(z.string()),
    formato: z.literal(2),
    sensor: Id,
    chip: Id,
    placa: Id,
    fecha: z.iso.datetime({ offset: true }),
    metodo: Text,
    pasos: z.array(TimingStepSchema).check(z.minLength(1)),
    autores: z.array(Author).check(z.minLength(1)),
    licencia: Text,
    atribucion: z.optional(Text),
  })
  .check(z.refine((t) => new Set(t.pasos.map((p) => p.id)).size === t.pasos.length, "each step id once"));
export type SensorTiming = z.infer<typeof SensorTimingSchema>;

// ---- the verdict, decision D2

export type FidelityVerdict = "bueno" | "aceptable" | "pobre";

/** The worst of several verdicts (a model's is its worst magnitude's). */
export const worstFidelity = (vs: readonly FidelityVerdict[]): FidelityVerdict =>
  vs.includes("pobre") ? "pobre" : vs.includes("aceptable") ? "aceptable" : "bueno";

/**
 * Conversion with the chip's calibration (BME688, BMM350): good when the platform gives what the
 * board gave, exactly or within 1 LSB. Any larger difference is poor: a conversion is not noise.
 */
export function conversionVerdict(maxDifferenceLsb: number): FidelityVerdict {
  return Math.abs(maxDifferenceLsb) <= 1 ? "bueno" : "pobre";
}

/** The margins of a good statistical model; "aceptable" doubles each margin's distance from the ideal. */
export const STATISTICAL_MARGINS = {
  /** |error_medio| ≤ 0.1 · sd_real. */
  meanErrorOfSd: 0.1,
  sdRatio: [0.8, 1.25] as const,
  /** Only for an IMU (BMI270): the Allan deviation at 1 s. */
  allanRatio: [0.7, 1.4] as const,
} as const;

// Rounded: 1 − 2·(1 − 0.8) is 0.6000000000000001 in floating point, and 0.6 must be inside.
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;
const widen = ([lo, hi]: readonly [number, number]): [number, number] => [round6(1 - 2 * (1 - lo)), round6(1 + 2 * (hi - 1))];
const inside = (v: number | undefined, [lo, hi]: readonly [number, number]) => v === undefined || (v >= lo && v <= hi);

/**
 * Decision D2.1 (2026-12-17): the scenarios at rest. A rest model's mean error measures how much the
 * place or the chip's offset moved between the two sessions, against the tiny noise of the second
 * one; there the bound is max(0.1·sd_real, the sensor's datasheet tolerance).
 */
export const REST_SCENARIOS = ["quieto", "reposo"] as const;
export const isRestScenario = (scenario: string): boolean => (REST_SCENARIOS as readonly string[]).includes(scenario);

/** The datasheet tolerance a sensor declares for a magnitude (its module.json, tolerancias_reposo). */
export function restToleranceOf(
  component: { readonly tolerancias_reposo?: readonly { readonly magnitudes: readonly string[]; readonly valor: number }[] | undefined } | undefined,
  magnitude: string,
): number | undefined {
  return component?.tolerancias_reposo?.find((t) => t.magnitudes.includes(magnitude))?.valor;
}

export interface StatisticalInput {
  readonly error_medio: number;
  readonly razon_sd?: number | undefined;
  readonly razon_allan_1s?: number | undefined;
  /** The SD of the held-out real data, in the magnitude's unit. */
  readonly sd_real: number;
}

/**
 * A statistical model (noise and drift, a replay) for one magnitude. Good: |error_medio| ≤
 * 0.1·sd_real, razon_sd in 0.8–1.25 and, on an IMU, razon_allan_1s in 0.7–1.4. Acceptable: within
 * twice those margins (0.2·sd_real, 0.6–1.5, 0.4–1.8). Poor otherwise. A missing ratio is not judged.
 *
 * D2.1: with `restTolerance` (only for a scenario at rest, from the datasheet), the mean-error bound
 * is max(0.1·sd_real, restTolerance), and twice that for acceptable. Nothing else changes.
 */
export function statisticalVerdict(
  m: StatisticalInput,
  options: { readonly imu: boolean; readonly restTolerance?: number | undefined },
): FidelityVerdict {
  const err = Math.abs(m.error_medio);
  const allan = options.imu ? m.razon_allan_1s : undefined;
  const bound = Math.max(STATISTICAL_MARGINS.meanErrorOfSd * m.sd_real, options.restTolerance ?? 0);
  const ok = (factor: number, sd: readonly [number, number], al: readonly [number, number]) =>
    err <= factor * bound && inside(m.razon_sd, sd) && inside(allan, al);
  if (ok(1, STATISTICAL_MARGINS.sdRatio, STATISTICAL_MARGINS.allanRatio)) return "bueno";
  if (ok(2, widen(STATISTICAL_MARGINS.sdRatio), widen(STATISTICAL_MARGINS.allanRatio))) return "aceptable";
  return "pobre";
}

/** Timing: the simulated median within ±10 % of the measured one is good, within ±25 % acceptable. */
export function timingVerdict(measuredMs: number, simulatedMs: number): FidelityVerdict {
  if (measuredMs <= 0) return simulatedMs === measuredMs ? "bueno" : "pobre";
  const rel = Math.abs(simulatedMs - measuredMs) / measuredMs;
  return rel <= 0.1 ? "bueno" : rel <= 0.25 ? "aceptable" : "pobre";
}
