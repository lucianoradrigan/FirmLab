import { seededGaussian } from "./stats.ts";

// Etapa 17.3: the engine of the sensor models (contract §5.4). A model says where a sensor's
// values come from over time: a real capture replayed, the value the student sets plus the noise
// and drift a still chip showed, the response to an event (a blow, a tap), or a measured relation
// (angle → field). The engine gives, at a time t, each magnitude in its units and, when the
// capture kept them, the raw registers; the register models (bme688.ts…) turn that into what a
// driver reads. Everything random comes from one seed, so a run repeats exactly.
//
// The types here are structural: pack-schema's SensorModelFile fits them, without sim-core
// depending on pack-schema.

export interface ModelMagnitudeSpec {
  readonly nombre: string;
  readonly unidad: string;
  readonly registro?: string | undefined;
  readonly columna?: string | undefined;
}

export interface ModelSpec {
  readonly id: string;
  readonly sensor: string;
  readonly tipo: "reproduccion" | "ruido-deriva" | "respuesta" | "tabla";
  readonly origen: { readonly escenario?: string | undefined; readonly capturas: readonly string[] };
  readonly magnitudes: readonly ModelMagnitudeSpec[];
  readonly calibracion: string | null;
  readonly parametros: unknown;
}

export interface ModelReading {
  /** Each magnitude, in its unit. */
  readonly values: Readonly<Record<string, number>>;
  /** Raw registers, when the capture kept them (replays only). */
  readonly raw: Readonly<Record<string, number>> | null;
}

export interface NoiseSpec {
  readonly sesgo: number;
  readonly ruido_blanco_sd: number;
  readonly ar1_phi: number;
  readonly paseo_aleatorio_sd: number;
  readonly coef_temperatura?: number | undefined;
  readonly temp_ref_c?: number | undefined;
}

export interface ResponseSpec {
  readonly forma: "primer-orden" | "segundo-orden" | "impulso";
  readonly ganancia: number;
  readonly tau_s: number;
  readonly zeta?: number | undefined;
  readonly retardo_s?: number | undefined;
  readonly duracion_s?: number | undefined;
}

/** The event each scenario answers by default (contract §5.1), when the model names none. */
export const SCENARIO_EVENTS: Readonly<Record<string, string>> = {
  soplido: "soplar",
  "mano-encima": "calor",
  ventilacion: "aire",
  golpecito: "golpe",
  agitar: "agitar",
  vibracion: "vibrar",
  "iman-cerca": "iman",
  "cerca-notebook": "notebook",
};

/** The scenario of a model: its own, or the folder of its first capture (capturas/<escenario>/<sesion>). */
export function modelScenario(model: Pick<ModelSpec, "origen">): string | null {
  return model.origen.escenario ?? model.origen.capturas[0]?.split("/")[1] ?? null;
}

const DEFAULT_RATE_HZ = 100;

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The parameters of each magnitude, from either shape of the file (pack-schema modelParamsByMagnitude). */
function perMagnitude<T>(params: unknown): { per: Readonly<Record<string, T>>; settings: Readonly<Record<string, unknown>> } {
  if (!isRecord(params)) return { per: {}, settings: {} };
  if (isRecord(params["magnitudes"])) return { per: params["magnitudes"] as Record<string, T>, settings: params };
  const per: Record<string, T> = {};
  const settings: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (isRecord(v)) per[k] = v as T;
    else settings[k] = v;
  }
  return { per, settings };
}

/** A capture's CSV as columns of numbers (the first one t_s). */
export function readCsvColumns(text: string): { columns: string[]; data: number[][] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const columns = (lines[0] ?? "").split(",").map((c) => c.trim());
  const data = columns.map(() => [] as number[]);
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    columns.forEach((_, i) => data[i]?.push(Number(cells[i])));
  }
  return { columns, data };
}

/** The column a replayed magnitude reads (pack-schema replayColumn). */
export function replayColumnOf(m: ModelMagnitudeSpec, columns: readonly string[]): string | undefined {
  if (m.columna) return columns.includes(m.columna) ? m.columna : undefined;
  if (columns.includes(m.nombre)) return m.nombre;
  return columns.find((c) => c.startsWith(`${m.nombre}_`) && c !== m.registro);
}

/** The step response of a first- or second-order system with unit gain, at t ≥ 0. */
function step(shape: ResponseSpec, t: number): number {
  if (t <= 0) return 0;
  if (shape.forma === "primer-orden") return 1 - Math.exp(-t / shape.tau_s);
  const wn = 1 / shape.tau_s;
  const z = shape.zeta ?? 0.7;
  if (z < 1) {
    const wd = wn * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * wn * t) * (Math.cos(wd * t) + (z / Math.sqrt(1 - z * z)) * Math.sin(wd * t));
  }
  if (z === 1) return 1 - Math.exp(-wn * t) * (1 + wn * t);
  const r = Math.sqrt(z * z - 1);
  const s1 = -wn * (z - r);
  const s2 = -wn * (z + r);
  return 1 - (s2 * Math.exp(s1 * t) - s1 * Math.exp(s2 * t)) / (s2 - s1);
}

/** What one event adds, `t` seconds after it was triggered. */
export function responseAt(shape: ResponseSpec, t: number): number {
  const u = t - (shape.retardo_s ?? 0);
  if (u < 0) return 0;
  if (shape.forma === "impulso") {
    const z = shape.zeta;
    if (z === undefined || z >= 1) return shape.ganancia * Math.exp(-u / shape.tau_s);
    const wn = 1 / shape.tau_s;
    return shape.ganancia * Math.exp(-z * wn * u) * Math.sin(wn * Math.sqrt(1 - z * z) * u);
  }
  const on = step(shape, u);
  const off = shape.duracion_s === undefined ? 0 : step(shape, u - shape.duracion_s);
  return shape.ganancia * (on - off);
}

/** Linear interpolation in rising x, clamped at the ends, or wrapped when cyclic. */
export function interpolate(points: readonly (readonly number[])[], x: number, column: number, period: number | null): number {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return 0;
  let u = x;
  if (period && period > 0) u = (((x - (first[0] ?? 0)) % period) + period) % period + (first[0] ?? 0);
  if (u <= (first[0] ?? 0)) return first[column] ?? 0;
  if (u >= (last[0] ?? 0)) return last[column] ?? 0;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    const a = points[i - 1];
    if (!a || !b) continue;
    const xb = b[0] ?? 0;
    if (u <= xb) {
      const xa = a[0] ?? 0;
      const f = (u - xa) / (xb - xa);
      return (a[column] ?? 0) + f * ((b[column] ?? 0) - (a[column] ?? 0));
    }
  }
  return last[column] ?? 0;
}

export interface ModelEngineOptions {
  /** The seed of every random draw (default 1). */
  readonly seed?: number;
  /** A replay's data.csv text. */
  readonly csv?: string;
}

/**
 * One model running. sample(t) is called with a time that grows (seconds since start); a time
 * earlier than the last one starts the model again, so seeking back repeats the same run.
 */
export class SensorModelEngine {
  readonly model: ModelSpec;
  /** The event a response model answers (null for the other types). */
  readonly event: string | null;
  private readonly seed: number;
  private base: Record<string, number> = {};
  private input = 0;
  private ambient = 25;
  private triggers: number[] = [];
  private last = 0;
  // ruido-deriva
  private readonly rate: number;
  private steps = 0;
  private noise: { ar: number; walk: number; gauss: () => number }[] = [];
  // reproduccion
  private replay: { t: number[]; values: Record<string, number[]>; raw: Record<string, number[]>; loop: boolean } | null = null;

  constructor(model: ModelSpec, options: ModelEngineOptions = {}) {
    this.model = model;
    this.seed = options.seed ?? 1;
    const { settings } = perMagnitude<unknown>(model.parametros);
    const rate = settings["frecuencia_hz"];
    this.rate = typeof rate === "number" && rate > 0 ? rate : DEFAULT_RATE_HZ;
    const event = settings["evento"];
    this.event = model.tipo === "respuesta" ? (typeof event === "string" ? event : (SCENARIO_EVENTS[modelScenario(model) ?? ""] ?? "evento")) : null;
    if (model.tipo === "reproduccion") this.replay = this.loadReplay(options.csv ?? "");
    if (model.tipo === "tabla") this.input = this.tableRange().min;
    this.reset();
  }

  /** Back to the start: time 0, no events, the noise from its seed again. */
  reset(): void {
    this.steps = 0;
    this.last = 0;
    this.triggers = [];
    this.noise = this.model.magnitudes.map((_, i) => ({ ar: 0, walk: 0, gauss: seededGaussian((this.seed * 7919 + i * 104729) >>> 0) }));
  }

  /** The values the student sets (the manual slider): the base of ruido-deriva and respuesta. */
  setBase(values: Readonly<Record<string, number>>): void {
    this.base = { ...this.base, ...values };
  }

  /** What a table's input is set to (an angle, a distance). */
  setInput(x: number): void {
    this.input = x;
  }

  /** The table's input and its range. */
  tableRange(): { name: string; unit: string; min: number; max: number } {
    const p = this.model.parametros as { entrada?: { nombre?: string; unidad?: string; min?: number; max?: number }; puntos?: number[][] };
    const xs = (p.puntos ?? []).map((r) => r[0] ?? 0);
    return {
      name: p.entrada?.nombre ?? "x",
      unit: p.entrada?.unidad ?? "",
      min: p.entrada?.min ?? Math.min(...xs),
      max: p.entrada?.max ?? Math.max(...xs),
    };
  }

  /** The ambient temperature a temperature coefficient refers to (°C). */
  setAmbient(celsius: number): void {
    this.ambient = celsius;
  }

  /** The event, now (the time of the last sample). */
  trigger(): void {
    this.triggers.push(this.last);
  }

  /** How long a replay lasts, in seconds (null for the other types). */
  duration(): number | null {
    const t = this.replay?.t;
    return t?.length ? (t[t.length - 1] ?? 0) - (t[0] ?? 0) : null;
  }

  sample(t: number): ModelReading {
    if (t < this.last) {
      const triggers = this.triggers.filter((x) => x <= t);
      this.reset();
      this.triggers = triggers;
    }
    this.last = t;
    switch (this.model.tipo) {
      case "reproduccion":
        return this.replayAt(t);
      case "ruido-deriva":
        return { values: this.noiseAt(t), raw: null };
      case "respuesta":
        return { values: this.responseValues(t), raw: null };
      case "tabla":
        return { values: this.tableValues(), raw: null };
    }
  }

  private baseOf(name: string): number {
    return this.base[name] ?? 0;
  }

  private noiseAt(t: number): Record<string, number> {
    const { per } = perMagnitude<NoiseSpec>(this.model.parametros);
    const dt = 1 / this.rate;
    // Each sample period the AR(1) noise and the random walk move once. Their parameters are
    // what a still capture shows: ruido_blanco_sd is the noise's own standard deviation, so the
    // innovation is scaled by √(1 − φ²); the walk grows by paseo_aleatorio_sd per √s.
    const target = Math.min(Math.floor(t * this.rate + 1e-9), this.steps + 600 * this.rate);
    for (; this.steps < target; this.steps++)
      this.model.magnitudes.forEach((m, i) => {
        const p = per[m.nombre];
        const s = this.noise[i];
        if (!p || !s) return;
        s.ar = p.ar1_phi * s.ar + p.ruido_blanco_sd * Math.sqrt(1 - p.ar1_phi ** 2) * s.gauss();
        s.walk += p.paseo_aleatorio_sd * Math.sqrt(dt) * s.gauss();
      });
    const out: Record<string, number> = {};
    this.model.magnitudes.forEach((m, i) => {
      const p = per[m.nombre];
      const s = this.noise[i];
      const temp = p?.coef_temperatura ? p.coef_temperatura * (this.ambient - (p.temp_ref_c ?? 25)) : 0;
      out[m.nombre] = this.baseOf(m.nombre) + (p ? p.sesgo + (s?.ar ?? 0) + (s?.walk ?? 0) + temp : 0);
    });
    return out;
  }

  private responseValues(t: number): Record<string, number> {
    const { per } = perMagnitude<ResponseSpec>(this.model.parametros);
    const out: Record<string, number> = {};
    for (const m of this.model.magnitudes) {
      const p = per[m.nombre];
      out[m.nombre] = this.baseOf(m.nombre) + (p ? this.triggers.reduce((a, at) => a + responseAt(p, t - at), 0) : 0);
    }
    return out;
  }

  private tableValues(): Record<string, number> {
    const p = this.model.parametros as { entrada?: { min?: number; max?: number; ciclica?: boolean }; puntos?: number[][] };
    const points = p.puntos ?? [];
    let period: number | null = null;
    if (p.entrada?.ciclica) {
      const xs = points.map((r) => r[0] ?? 0);
      period = p.entrada.min !== undefined && p.entrada.max !== undefined ? p.entrada.max - p.entrada.min : Math.max(...xs) - Math.min(...xs);
    }
    const out: Record<string, number> = {};
    this.model.magnitudes.forEach((m, i) => {
      out[m.nombre] = interpolate(points, this.input, i + 1, period);
    });
    return out;
  }

  private loadReplay(csv: string): { t: number[]; values: Record<string, number[]>; raw: Record<string, number[]>; loop: boolean } {
    const { columns, data } = readCsvColumns(csv);
    const col = (name: string) => data[columns.indexOf(name)] ?? [];
    const p = isRecord(this.model.parametros) ? this.model.parametros : {};
    const values: Record<string, number[]> = {};
    const raw: Record<string, number[]> = {};
    for (const m of this.model.magnitudes) {
      const c = replayColumnOf(m, columns);
      if (c) values[m.nombre] = col(c);
      if (m.registro && columns.includes(m.registro)) raw[m.registro] = col(m.registro);
    }
    // Registers no magnitude names (the BME688's gas_range) come along when the CSV has them.
    for (const c of columns) if (c === "gas_range") raw[c] = col(c);
    return { t: col("t_s"), values, raw, loop: p["bucle"] !== false };
  }

  private replayAt(t: number): ModelReading {
    const r = this.replay;
    if (!r || r.t.length === 0) return { values: {}, raw: null };
    const t0 = r.t[0] ?? 0;
    const end = r.t[r.t.length - 1] ?? t0;
    // One more sample period after the last row, so a loop does not repeat its edge.
    const period = end - t0 + (r.t.length > 1 ? (end - t0) / (r.t.length - 1) : 1);
    let u = t0 + t;
    if (r.loop && period > 0) u = t0 + (t % period);
    // The last row at or before u: a chip gives discrete measurements, held until the next.
    let lo = 0;
    let hi = r.t.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((r.t[mid] ?? 0) <= u) lo = mid;
      else hi = mid - 1;
    }
    const values: Record<string, number> = {};
    for (const [k, v] of Object.entries(r.values)) values[k] = v[lo] ?? 0;
    const rawKeys = Object.keys(r.raw);
    const raw: Record<string, number> | null = rawKeys.length ? {} : null;
    if (raw) for (const k of rawKeys) raw[k] = r.raw[k]?.[lo] ?? 0;
    return { values, raw };
  }
}
