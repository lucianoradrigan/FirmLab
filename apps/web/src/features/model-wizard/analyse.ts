import {
  looksLikeEmail,
  MODEL_CSV_MAX_BYTES,
  type ModelIssue,
  parseNumericCsv,
  type SPDX_LICENSES,
  validateSensorModel,
} from "@firmlab/pack-schema/sensor-model";
import { isRestScenario, statisticalVerdict } from "@firmlab/pack-schema/sensor-fidelity";
import {
  channelMap,
  fitNoise,
  fitResponse,
  fitTable,
  holdout,
  type MagnitudeMetrics,
  metricsOf,
  type ModelledSensor,
  type ModelSpec,
  pick,
  predict,
  rateOf,
  SCENARIO_EVENTS,
  SENSOR_CHANNELS,
  standardDeviation,
  type Verdict,
  verdictOf,
  worstVerdict,
} from "@firmlab/sim-core/sensors";

// Etapa 17.6: a student's own sensor model from a capture, in the browser. The capture's CSV and
// the form become the contract's files (meta.json, model.json, metricas.json; data.csv), fitted
// and validated here on a held-out part, and checked by the same validator the repository's models
// pass (pack-schema). Pure: the page (ModelWizard.tsx) only shows what this returns.

export type ModelKind = "reproduccion" | "ruido-deriva" | "respuesta" | "tabla";
export const MODEL_KINDS: readonly ModelKind[] = ["ruido-deriva", "respuesta", "tabla", "reproduccion"];
export type License = (typeof SPDX_LICENSES)[number];

export interface WizardForm {
  readonly sensor: ModelledSensor;
  readonly kind: ModelKind;
  /** The scenario id (contract §5.1), lower case with hyphens. */
  readonly scenario: string;
  /** What a new scenario is (required when it is not one of the contract's). */
  readonly scenarioText: string;
  readonly board: string;
  readonly chip: string;
  /** ISO 8601 with its offset. */
  readonly date: string;
  readonly conditions: string;
  /** Names only, one per entry. */
  readonly authors: readonly string[];
  readonly license: License;
  /** The CSV column of each magnitude the model covers ("" = left out). */
  readonly columns: Readonly<Record<string, string>>;
  /** tabla: the column of what the student moves, its unit and whether it wraps (an angle). */
  readonly input: { readonly column: string; readonly unit: string; readonly cyclic: boolean };
}

/** Why a capture or a form cannot become a model. */
export type Problem =
  | { readonly kind: "private"; readonly where: string; readonly what: "mac" | "ip" | "email" }
  | { readonly kind: "csv"; readonly detail: string }
  | { readonly kind: "too-big" }
  | { readonly kind: "no-time" }
  | { readonly kind: "too-short" }
  | { readonly kind: "no-magnitude" }
  | { readonly kind: "no-input" }
  | { readonly kind: "field"; readonly field: "scenario" | "scenarioText" | "board" | "chip" | "date" | "conditions" | "authors" }
  | { readonly kind: "issue"; readonly issue: ModelIssue };

export interface ChartSeries {
  readonly name: string;
  readonly unit: string;
  readonly t: readonly number[];
  readonly measured: readonly number[];
  readonly model: readonly number[];
}

export interface Analysis {
  readonly id: string;
  /** The files, by their path in the contract's delivery (entregas/sensores/<sensor>/…). */
  readonly files: Readonly<Record<string, string>>;
  readonly metrics: Readonly<Record<string, MagnitudeMetrics>>;
  readonly verdict: Verdict;
  /**
   * Etapa 20.8: the rule behind the verdict: D2 for noise and replays, provisional (RMSE) otherwise.
   * Etapa 21.1: d2.1 when the scenario is at rest and the sensor's datasheet gave a tolerance.
   */
  readonly rule: "d2" | "d2.1" | "provisional";
  readonly chart: readonly ChartSeries[];
  /** How many samples fitted the model and how many checked it. */
  readonly split: { readonly fit: number; readonly check: number };
}

export const SCENARIOS_BY_SENSOR: Readonly<Record<ModelledSensor, readonly string[]>> = {
  bme688: ["reposo", "encendido-frio", "soplido", "mano-encima", "ventilacion"],
  bmi270: ["quieto", "seis-caras", "giro-x", "giro-y", "giro-z", "agitar", "golpecito", "vibracion"],
  bmm350: ["quieto", "giro-horizontal", "iman-cerca", "cerca-notebook"],
};

const MAC = /(?<![0-9a-f])[0-9a-f]{2}([:-])[0-9a-f]{2}(?:\1[0-9a-f]{2}){4}(?![0-9a-f])/i;
// Bounded by anything but a digit or a dot (not \b: "nodo_10.0.0.7" has a word character before it).
const IPV4 = /(?<![\d.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?![\d.])/;
const IPV6 = /\b[0-9a-f]{1,4}(?::[0-9a-f]{0,4}){4,7}\b/i;
const ID = /^[a-z0-9][a-z0-9-]*$/;

/** What in a text looks like a device's or a person's identifier: never in a shared model. */
export function privateText(text: string): "mac" | "ip" | "email" | null {
  if (MAC.test(text)) return "mac";
  if (looksLikeEmail(text) || /\S+@\S+\.\S+/.test(text)) return "email";
  if (IPV4.test(text) || IPV6.test(text)) return "ip";
  return null;
}

/** The column a magnitude reads by default: its own name, or the first "<name>_…" column. */
export function defaultColumn(name: string, columns: readonly string[]): string {
  return columns.find((c) => c === name) ?? columns.find((c) => c.startsWith(`${name}_`) && !c.endsWith("_raw")) ?? "";
}

/** The CSV's columns, for the form (empty when it does not parse). */
export function csvColumns(text: string): string[] {
  return (text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "").split(",").map((c) => c.trim()).filter(Boolean);
}

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

function formProblems(form: WizardForm): Problem[] {
  const out: Problem[] = [];
  if (!ID.test(form.scenario)) out.push({ kind: "field", field: "scenario" });
  if (!SCENARIOS_BY_SENSOR[form.sensor].includes(form.scenario) && !form.scenarioText.trim()) out.push({ kind: "field", field: "scenarioText" });
  if (!ID.test(form.board)) out.push({ kind: "field", field: "board" });
  if (!ID.test(form.chip)) out.push({ kind: "field", field: "chip" });
  if (Number.isNaN(Date.parse(form.date)) || !/(Z|[+-]\d\d:\d\d)$/.test(form.date)) out.push({ kind: "field", field: "date" });
  if (!form.conditions.trim()) out.push({ kind: "field", field: "conditions" });
  if (!form.authors.some((a) => a.trim())) out.push({ kind: "field", field: "authors" });
  const texts: [string, string][] = [
    ["scenarioText", form.scenarioText],
    ["board", form.board],
    ["chip", form.chip],
    ["conditions", form.conditions],
    ...form.authors.map((a, i): [string, string] => [`authors.${i}`, a]),
  ];
  for (const [where, text] of texts) {
    const what = privateText(text);
    if (what) out.push({ kind: "private", where, what });
  }
  return out;
}

/**
 * The capture and the form, fitted and validated; or what stops it.
 * `restTolerances`: the sensor's datasheet tolerances by magnitude (module.json, tolerancias_reposo),
 * used only when the scenario is at rest (decision D2.1).
 */
export function analyse(
  csv: string,
  form: WizardForm,
  seed = 1,
  restTolerances: Readonly<Record<string, number>> = {},
): { readonly problems: readonly Problem[]; readonly analysis: Analysis | null } {
  const problems = formProblems(form);
  if (new TextEncoder().encode(csv).length > MODEL_CSV_MAX_BYTES) return { problems: [...problems, { kind: "too-big" }], analysis: null };
  // A MAC, an IP or an e-mail anywhere in the file (a header, a stray column) stops it first.
  const header = csvColumns(csv);
  for (const c of header) {
    const what = privateText(c);
    if (what) problems.push({ kind: "private", where: `csv:${c}`, what });
  }
  const what = privateText(csv);
  if (what && !problems.some((p) => p.kind === "private" && p.where.startsWith("csv:"))) problems.push({ kind: "private", where: "csv", what });
  if (problems.some((p) => p.kind === "private")) return { problems, analysis: null };

  const parsed = parseNumericCsv(csv);
  if (parsed.bad) return { problems: [...problems, { kind: "csv", detail: `${parsed.bad.column}, line ${parsed.bad.line}` }], analysis: null };
  const col = (name: string) => {
    const i = parsed.columns.indexOf(name);
    return i < 0 ? [] : parsed.rows.map((r) => r[i] ?? 0);
  };
  if (parsed.columns[0] !== "t_s") return { problems: [...problems, { kind: "no-time" }], analysis: null };
  const t = col("t_s");
  if (t.length < 20) return { problems: [...problems, { kind: "too-short" }], analysis: null };
  const channels = SENSOR_CHANNELS[form.sensor].magnitudes;
  const chosen = channels.filter((m) => form.columns[m.name] && parsed.columns.includes(form.columns[m.name] ?? ""));
  if (!chosen.length) return { problems: [...problems, { kind: "no-magnitude" }], analysis: null };
  if (form.kind === "tabla" && !parsed.columns.includes(form.input.column)) problems.push({ kind: "no-input" });
  if (problems.length) return { problems, analysis: null };

  const rate = rateOf(t);
  const duration = (t[t.length - 1] ?? 0) - (t[0] ?? 0);
  const id = slug(`${form.sensor}-${form.scenario}-${form.chip}`);
  const magnitudes = chosen.map((m) => ({ nombre: m.name, unidad: m.unit, columna: form.columns[m.name] ?? m.name }));
  const series = Object.fromEntries(chosen.map((m) => [m.name, col(form.columns[m.name] ?? m.name)]));
  const split = holdout(t.length, form.kind === "ruido-deriva" || form.kind === "reproduccion" ? "time" : "spread");
  const tFit = pick(t, split.fit);
  const tCheck = pick(t, split.check);

  let parametros: unknown;
  let options: Parameters<typeof predict>[2] = { seed };
  const label = form.scenario;
  switch (form.kind) {
    case "ruido-deriva": {
      const fits = Object.fromEntries(chosen.map((m) => [m.name, fitNoise(pick(series[m.name] ?? [], split.fit), rate)]));
      parametros = {
        frecuencia_hz: Number(rate.toPrecision(4)),
        magnitudes: Object.fromEntries(
          Object.entries(fits).map(([n, f]) => [n, { sesgo: 0, ruido_blanco_sd: Number(f.ruido_blanco_sd.toPrecision(4)), ar1_phi: Number(f.ar1_phi.toFixed(4)), paseo_aleatorio_sd: Number(f.paseo_aleatorio_sd.toPrecision(4)) }]),
        ),
      };
      options = { seed, base: Object.fromEntries(Object.entries(fits).map(([n, f]) => [n, f.media])) };
      break;
    }
    case "respuesta": {
      const fits = Object.fromEntries(chosen.map((m) => [m.name, fitResponse(tFit, pick(series[m.name] ?? [], split.fit))]));
      const start = Math.min(...Object.values(fits).map((f) => f.start));
      parametros = {
        evento: SCENARIO_EVENTS[form.scenario] ?? "evento",
        magnitudes: Object.fromEntries(
          Object.entries(fits).map(([n, f]) => [n, { ...f.params, ...(f.start - start > 1e-9 ? { retardo_s: Number((f.start - start).toPrecision(4)) } : {}) }]),
        ),
      };
      options = { seed, start, base: Object.fromEntries(Object.entries(fits).map(([n, f]) => [n, f.base])) };
      break;
    }
    case "tabla": {
      const x = col(form.input.column);
      const xFit = pick(x, split.fit);
      const tables = chosen.map((m) => fitTable(xFit, pick(series[m.name] ?? [], split.fit)));
      const points = (tables[0] ?? []).map((row, i) => [row[0] ?? 0, ...tables.map((tb) => tb[i]?.[1] ?? 0)]);
      parametros = {
        entrada: { nombre: slug(form.input.column).replace(/-/g, "_") || "x", unidad: form.input.unit || "-", min: Math.min(...x), max: Math.max(...x), ...(form.input.cyclic ? { ciclica: true } : {}) },
        puntos: points,
      };
      options = { seed, input: pick(x, split.check) };
      break;
    }
    case "reproduccion":
      parametros = { archivo: "data.csv", columnas: magnitudes.map((m) => m.columna), bucle: true };
      break;
  }

  const model = {
    formato: 1,
    id,
    sensor: form.sensor,
    tipo: form.kind,
    nombre: { es: `${form.sensor.toUpperCase()} ${label} (${form.board}, ${form.chip})`, en: `${form.sensor.toUpperCase()} ${label} (${form.board}, ${form.chip})` },
    descripcion: { es: form.conditions.trim(), en: form.conditions.trim() },
    origen: { placa: form.board, chip: form.chip, escenario: form.scenario, capturas: [`capturas/${form.scenario}/s01`], autores: form.authors.map((a) => a.trim()).filter(Boolean), licencia: form.license },
    magnitudes,
    calibracion: null,
    parametros,
  };

  // What the model gives at the held-out samples (a replay: the fitted part's own samples, so the
  // check says whether one part of the capture stands for the rest).
  const predicted: Record<string, number[]> =
    form.kind === "reproduccion"
      ? Object.fromEntries(chosen.map((m) => [m.name, pick(series[m.name] ?? [], split.fit).slice(0, split.check.length)]))
      : predict(model as ModelSpec, tCheck, options);
  const metrics: Record<string, MagnitudeMetrics> = {};
  const verdicts: Verdict[] = [];
  let usedRest = false;
  const chart: ChartSeries[] = [];
  const checkRate = form.kind === "ruido-deriva" || form.kind === "reproduccion" ? rate : rate * (split.check.length / t.length);
  for (const m of chosen) {
    const measured = pick(series[m.name] ?? [], split.check);
    const modelled = predicted[m.name] ?? [];
    const fitted = metricsOf(measured, modelled, checkRate);
    // Etapa 20.8: a noise model or a replay is judged by D2, the rule the repository's models pass
    // (sensor-fidelity.ts), which needs the held-out data's SD; a response or a table, which D2 does
    // not cover, keeps its RMSE rule (verdictOf).
    const statistical = form.kind === "ruido-deriva" || form.kind === "reproduccion";
    const mm: MagnitudeMetrics = statistical ? { ...fitted, sd_real: Number(standardDeviation(measured).toPrecision(4)) } : fitted;
    metrics[m.name] = mm;
    // Etapa 21.1 (D2.1): at rest, the mean error may also reach the datasheet's tolerance.
    const restTolerance = statistical && isRestScenario(form.scenario) ? restTolerances[m.name] : undefined;
    if (restTolerance !== undefined) usedRest = true;
    verdicts.push(
      statistical
        ? statisticalVerdict({ ...fitted, sd_real: standardDeviation(measured) }, { imu: form.sensor === "bmi270", restTolerance })
        : verdictOf(form.kind, mm, measured),
    );
    chart.push({ name: m.name, unit: m.unit, t: tCheck, measured, model: modelled });
  }
  const verdict = worstVerdict(verdicts);
  const metricas = {
    validado_con: [form.kind === "ruido-deriva" || form.kind === "reproduccion" ? `capturas/${form.scenario}/s01 (last 30 %)` : `capturas/${form.scenario}/s01 (every 3rd sample)`],
    por_magnitud: metrics,
    veredicto: verdict,
    notas:
      form.kind === "ruido-deriva" || form.kind === "reproduccion"
        ? "Validated in the browser on a held-out part of the same capture (Etapa 17.6). Verdict v2 (D2): |error_medio| ≤ 0.1·sd_real, razon_sd 0.8–1.25 and, on an IMU, razon_allan_1s 0.7–1.4 = good; twice each margin = acceptable." +
          (usedRest ? " At rest (D2.1, Etapa 21.1): the mean error may reach max(0.1·sd_real, the datasheet's tolerance in module.json)." : "")
        : "Validated in the browser on a held-out part of the same capture (Etapa 17.6). D2 does not cover this kind of model: RMSE against the data's spread (≤ 0.3 good, ≤ 0.6 acceptable).",
  };
  const meta = {
    formato: 1,
    sensor: form.sensor,
    escenario: form.scenario,
    ...(SCENARIOS_BY_SENSOR[form.sensor].includes(form.scenario) ? {} : { descripcion_escenario: form.scenarioText.trim() }),
    chip: form.chip,
    placa: form.board,
    fecha: form.date,
    duracion_s: Number(duration.toPrecision(6)),
    frecuencia_hz: Number(rate.toPrecision(4)),
    config: {},
    condiciones: form.conditions.trim(),
    autores: model.origen.autores,
    licencia: form.license,
    columnas: Object.fromEntries(parsed.columns.map((c) => [c, c === "t_s" ? "s" : (chosen.find((m) => form.columns[m.name] === c)?.unit ?? (c.endsWith("_raw") || c.startsWith("adc_") ? "LSB" : "-"))])),
  };

  const modelFiles: Record<string, { size: number; text?: string }> = { "metricas.json": { size: 0, text: JSON.stringify(metricas) } };
  if (form.kind === "reproduccion") modelFiles["data.csv"] = { size: csv.length, text: csv };
  const { issues } = validateSensorModel({
    folder: id,
    sensorFolder: form.sensor,
    model,
    files: modelFiles,
    calibrations: {},
    catalog: new Set(Object.keys(SENSOR_CHANNELS)),
    channels: channelMap(),
  });
  if (issues.length) return { problems: issues.map((issue) => ({ kind: "issue", issue })), analysis: null };

  const root = `${form.sensor}/`;
  const files: Record<string, string> = {
    [`${root}capturas/${form.scenario}/s01/meta.json`]: json(meta),
    [`${root}capturas/${form.scenario}/s01/data.csv`]: csv,
    [`${root}modelos/${id}/model.json`]: json(model),
    [`${root}modelos/${id}/metricas.json`]: json(metricas),
  };
  if (form.kind === "reproduccion") files[`${root}modelos/${id}/data.csv`] = csv;
  return { problems: [], analysis: { id, files, metrics, verdict, rule: form.kind === "ruido-deriva" || form.kind === "reproduccion" ? (usedRest ? "d2.1" : "d2") : "provisional", chart, split: { fit: split.fit.length, check: split.check.length } } };
}
