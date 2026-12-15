import * as z from "zod/mini";

// Etapa 17.2: the sensor models (packs/components/<sensor>/models/<id>/), in the format of the
// contract between the IM-V2 bench and the platform (docs/modelos-de-sensor.md): model.json, what
// the platform runs; meta.json, one capture; metricas.json, the model against captures it was not
// fitted on; and the chip's calibration (packs/components/<sensor>/calibracion/<chip>.json). The
// field names are the contract's, in Spanish, so the bench's deliveries copy in unchanged.

/** The four kinds of model, all evaluated in plain TypeScript (sim-core), without ML libraries. */
export const SENSOR_MODEL_TYPES = ["reproduccion", "ruido-deriva", "respuesta", "tabla"] as const;
export type SensorModelType = (typeof SENSOR_MODEL_TYPES)[number];
export const MODEL_VERDICTS = ["bueno", "aceptable", "pobre"] as const;
export type ModelVerdict = (typeof MODEL_VERDICTS)[number];
export const RESPONSE_SHAPES = ["primer-orden", "segundo-orden", "impulso"] as const;
/** A replayed capture's data.csv at most (contract §5). */
export const MODEL_CSV_MAX_BYTES = 2 * 1024 * 1024;

/**
 * The SPDX identifiers a model, a capture or a calibration may carry: the usual ones for data and
 * code. Another one is added here when a contribution needs it (docs/modelos-de-sensor.md).
 */
export const SPDX_LICENSES = [
  "CC-BY-4.0",
  "CC-BY-SA-4.0",
  "CC0-1.0",
  "ODbL-1.0",
  "ODC-By-1.0",
  "PDDL-1.0",
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
] as const;

const Text = z.string().check(z.minLength(1));
const Id = z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/));
/** A magnitude or a CSV column: lower case, digits and underscores (acc_x, adc_temp, t_s). */
const Name = z.string().check(z.regex(/^[a-z][a-z0-9_]*$/));
const I18n = z.strictObject({ es: Text, en: Text });
/** Names only: an "@" means an e-mail address, which no pack keeps (the board kits' rule). */
const Author = z.string().check(z.minLength(1), z.regex(/^[^@]+$/));
const Authors = z.array(Author).check(z.minLength(1));
const Finite = z.number().check(z.refine(Number.isFinite));
const Positive = z.number().check(z.positive());

export const MagnitudeSchema = z.strictObject({
  /** The quantity, as sim-core names it for this sensor (acc_x, temp, mag_z…). */
  nombre: Name,
  unidad: Text,
  /** The raw register it comes from, as the sensor's register model names it (acc_x_raw, adc_temp). */
  registro: z.optional(Name),
  /** Counts per unit in the capture's configuration (4096 LSB/g at ±8 g). */
  escala_lsb_por_unidad: z.optional(Positive),
  /** The data.csv column with the converted value; by default the magnitude's name or the first `<nombre>_…` column. */
  columna: z.optional(Name),
});
export type Magnitude = z.infer<typeof MagnitudeSchema>;

export const ModelOriginSchema = z.strictObject({
  placa: Id,
  chip: Id,
  /** The scenario (contract §5.1); when absent it comes from the first capture's path. */
  escenario: z.optional(Id),
  capturas: z.array(Text),
  autores: Authors,
  licencia: Text,
  /** D3: the credit CC-BY asks for ("Medido por … en una IM-V2 de InertialMetrics"). */
  atribucion: z.optional(Text),
});

// ---- parameters, one shape per type (contract §5.4)

export const ReplayParamsSchema = z.strictObject({
  archivo: Text,
  columnas: z.array(Name).check(z.minLength(1)),
  bucle: z.optional(z.boolean()),
});

export const NoiseParamsSchema = z.strictObject({
  sesgo: Finite,
  ruido_blanco_sd: z.number().check(z.gte(0)),
  /** Correlation from one sample to the next, -1 < φ < 1. */
  ar1_phi: z.number().check(z.gt(-1), z.lt(1)),
  /** Drift per √s. */
  paseo_aleatorio_sd: z.number().check(z.gte(0)),
  /** Units per °C away from temp_ref_c. */
  coef_temperatura: z.optional(Finite),
  temp_ref_c: z.optional(Finite),
});
export type NoiseParams = z.infer<typeof NoiseParamsSchema>;

export const ResponseParamsSchema = z.strictObject({
  forma: z.enum(RESPONSE_SHAPES),
  ganancia: Finite,
  tau_s: Positive,
  zeta: z.optional(z.number().check(z.gte(0))),
  retardo_s: z.optional(z.number().check(z.gte(0))),
  /** How long the stimulus lasts (a blow, a hand above); absent, it stays on (a step). */
  duracion_s: z.optional(Positive),
});
export type ResponseParams = z.infer<typeof ResponseParamsSchema>;

/**
 * Per magnitude, the contract's shape; or, as written by the platform's own models, the
 * magnitudes under "magnitudes" next to model-wide settings. Both read the same (normalised in
 * sim-core): the sample rate an AR(1) needs, the event a response answers.
 */
const NoiseModelParams = z.union([
  z.strictObject({ frecuencia_hz: z.optional(Positive), magnitudes: z.record(Name, NoiseParamsSchema) }),
  z.record(Name, z.union([NoiseParamsSchema, Positive])),
]);
const ResponseModelParams = z.union([
  z.strictObject({ evento: z.optional(Id), magnitudes: z.record(Name, ResponseParamsSchema) }),
  z.record(Name, z.union([ResponseParamsSchema, Id])),
]);

export const TableParamsSchema = z.strictObject({
  /** What the student moves: an angle, a distance. */
  entrada: z.strictObject({ nombre: Name, unidad: Text, min: z.optional(Finite), max: z.optional(Finite), ciclica: z.optional(z.boolean()) }),
  /** [x, y] or, for several magnitudes, [x, y₁, y₂…] in the order of `magnitudes`; x rising. */
  puntos: z.array(z.array(Finite).check(z.minLength(2))).check(z.minLength(2)),
});

const ModelBase = {
  $schema: z.optional(z.string()),
  formato: z.literal(1),
  id: Id,
  sensor: Id,
  nombre: I18n,
  descripcion: I18n,
  origen: ModelOriginSchema,
  magnitudes: z.array(MagnitudeSchema).check(z.minLength(1)),
  /** "calibracion/chip-a.json", from the sensor's folder (packs/components/<sensor>/), or null. */
  calibracion: z.nullable(Text),
  /** The platform's placeholder models: not measured, said so in the interface. */
  sintetico: z.optional(z.boolean()),
};

export const SensorModelSchema = z.discriminatedUnion("tipo", [
  z.strictObject({ ...ModelBase, tipo: z.literal("reproduccion"), parametros: ReplayParamsSchema }),
  z.strictObject({ ...ModelBase, tipo: z.literal("ruido-deriva"), parametros: NoiseModelParams }),
  z.strictObject({ ...ModelBase, tipo: z.literal("respuesta"), parametros: ResponseModelParams }),
  z.strictObject({ ...ModelBase, tipo: z.literal("tabla"), parametros: TableParamsSchema }),
]);
export type SensorModelFile = z.infer<typeof SensorModelSchema>;

// ---- meta.json of a capture (contract §5.2)

export const CaptureMetaSchema = z.strictObject({
  $schema: z.optional(z.string()),
  formato: z.literal(1),
  sensor: Id,
  escenario: Id,
  /** A new scenario says what it is. */
  descripcion_escenario: z.optional(Text),
  chip: Id,
  placa: Id,
  fecha: z.iso.datetime({ offset: true }),
  duracion_s: Positive,
  frecuencia_hz: Positive,
  config: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  condiciones: Text,
  autores: Authors,
  licencia: Text,
  atribucion: z.optional(Text),
  columnas: z.record(Name, z.string()),
  /** Gaps in the data, never filled: [from, to] in t_s. */
  huecos: z.optional(z.array(z.tuple([Finite, Finite]))),
});
export type CaptureMeta = z.infer<typeof CaptureMetaSchema>;

// ---- metricas.json (contract §5.5)

export const ModelMetricsSchema = z.strictObject({
  $schema: z.optional(z.string()),
  validado_con: z.array(Text).check(z.minLength(1)),
  por_magnitud: z.record(
    Name,
    z.strictObject({
      error_medio: Finite,
      rmse: z.number().check(z.gte(0)),
      razon_sd: z.optional(z.number().check(z.gte(0))),
      razon_allan_1s: z.optional(z.number().check(z.gte(0))),
      /** Etapa 18.2: the SD of the held-out real data, which the verdict (D2) measures the mean error against. */
      sd_real: z.optional(z.number().check(z.gte(0))),
    }),
  ),
  veredicto: z.enum(MODEL_VERDICTS),
  notas: z.optional(z.string()),
});
export type ModelMetrics = z.infer<typeof ModelMetricsSchema>;

// ---- the chip's calibration (contract v2, decision D1: calibracion/<chip>.json, format 1)

const RegisterAddress = z.string().check(z.regex(/^0x[0-9a-fA-F]{1,2}$/));
/** Hex values separated by spaces: bytes ("77 64 03") or 16-bit words ("0a1f 3c00"). */
const HexValues = z.string().check(z.regex(/^[0-9a-fA-F]{2}(?:[0-9a-fA-F]{2})?(?: [0-9a-fA-F]{2}(?:[0-9a-fA-F]{2})?)*$/));

/** One run of values read in a row from the chip, from its first address (a register or an OTP word). */
export const CalibrationBlockSchema = z.strictObject({
  inicio: RegisterAddress,
  /** 8: register bytes (the BME688's NVM); 16: OTP words, high byte first (the BMM350). */
  ancho_bits: z.union([z.literal(8), z.literal(16)]),
  hex: HexValues,
});
export type CalibrationBlock = z.infer<typeof CalibrationBlockSchema>;

/** Where a chip keeps its factory calibration. */
export const CALIBRATION_SOURCES = ["nvm", "otp"] as const;

/**
 * D1, what was read from one chip: `crudo`, the values exactly as read (hex, with their first
 * address), so they can be decoded again; and `coeficientes`, decoded with the names the driver
 * and sim-core's register model use (t1, t2… on the BME688; offset_x, sens_x… on the BMM350).
 * The platform serves `crudo` to the driver; a test checks that both agree.
 */
export const CalibrationSchema = z
  .strictObject({
    $schema: z.optional(z.string()),
    formato: z.literal(1),
    sensor: Id,
    chip: Id,
    fuente: z.enum(CALIBRATION_SOURCES),
    /** How and when it was read (free text). */
    metodo: z.optional(Text),
    crudo: z.array(CalibrationBlockSchema).check(z.minLength(1)),
    coeficientes: z.record(z.string(), Finite),
    autores: z.optional(Authors),
    licencia: z.optional(Text),
    /** D3: the credit CC-BY asks for. */
    atribucion: z.optional(Text),
  })
  .check(
    z.refine((c) => c.crudo.every((b) => (c.fuente === "otp") === (b.ancho_bits === 16)), "crudo: 8-bit blocks for nvm, 16-bit for otp"),
  );
export type Calibration = z.infer<typeof CalibrationSchema>;

/** The values of one block, as numbers. */
export function blockValues(block: CalibrationBlock): number[] {
  return block.hex.split(" ").map((h) => Number.parseInt(h, 16));
}

/**
 * What a register model takes from a calibration file: the NVM bytes by address ("0x8a": 119…)
 * or the 32 OTP words (missing words are 0), as the "i2c" message of the emulator protocol carries them.
 */
export function calibrationRegisters(c: Pick<Calibration, "fuente" | "crudo">): { registros?: Record<string, number>; otp?: number[] } {
  if (c.fuente === "otp") {
    const otp = Array.from({ length: 32 }, () => 0);
    for (const b of c.crudo) blockValues(b).forEach((v, i) => {
      const word = Number.parseInt(b.inicio, 16) + i;
      if (word < 32) otp[word] = v & 0xffff;
    });
    return { otp };
  }
  const registros: Record<string, number> = {};
  for (const b of c.crudo) blockValues(b).forEach((v, i) => {
    registros[`0x${((Number.parseInt(b.inicio, 16) + i) & 0xff).toString(16).padStart(2, "0")}`] = v & 0xff;
  });
  return { registros };
}

/** The opposite: register bytes or OTP words into `crudo` blocks, one per run of consecutive addresses. */
export function calibrationBlocks(values: Readonly<Record<number, number>>, bits: 8 | 16): CalibrationBlock[] {
  const addresses = Object.keys(values).map(Number).sort((a, b) => a - b);
  const blocks: CalibrationBlock[] = [];
  let run: number[] = [];
  const flush = () => {
    const first = run[0];
    if (first === undefined) return;
    blocks.push({
      inicio: `0x${first.toString(16).padStart(2, "0")}`,
      ancho_bits: bits,
      hex: run.map((a) => (values[a] ?? 0).toString(16).padStart(bits / 4, "0")).join(" "),
    });
    run = [];
  };
  for (const a of addresses) {
    if (run.length > 0 && a !== (run[run.length - 1] ?? 0) + 1) flush();
    run.push(a);
  }
  flush();
  return blocks;
}

// ---- validation, with codes and messages in both languages

/** What sim-core models of a sensor: its magnitudes (with their unit) and its raw registers. */
export interface SensorChannels {
  readonly magnitudes: readonly { readonly name: string; readonly unit: string; readonly units?: readonly string[] }[];
  readonly registers: readonly string[];
  /** Whether the register model takes a chip's calibration (BME688, BMM350). */
  readonly calibrated: boolean;
}

export interface ModelIssue {
  /** Stable code (model.issues.<code> in the interface). */
  readonly code: string;
  readonly field: string;
  readonly params?: Readonly<Record<string, string | number>>;
  readonly message: { readonly en: string; readonly es: string };
}

export interface ModelInput {
  /** The model's folder name and its sensor's folder (packs/components/<sensor>/models/<folder>). */
  readonly folder: string;
  readonly sensorFolder: string;
  readonly model: unknown;
  /** The folder's other files, by name: data.csv's text, metricas.json's parsed JSON. */
  readonly files: Readonly<Record<string, { readonly size: number; readonly text?: string }>>;
  /** The sensor's calibration files, by path from the sensor's folder (calibracion/chip-a.json). */
  readonly calibrations: Readonly<Record<string, unknown>>;
  /** The catalogue's part ids (packs/components). */
  readonly catalog: ReadonlySet<string>;
  /** sim-core's register models, by sensor id. */
  readonly channels: ReadonlyMap<string, SensorChannels>;
}

const MESSAGES: Readonly<Record<string, { en: string; es: string }>> = {
  schema: { en: "{field}: {detail}", es: "{field}: {detail}" },
  "id-folder": { en: "The id {id} is not its folder's name, {folder}", es: "El id {id} no es el nombre de su carpeta, {folder}" },
  "sensor-folder": { en: "The model is for {sensor} but sits in {folder}'s folder", es: "El modelo es del {sensor} pero está en la carpeta de {folder}" },
  "unknown-sensor": { en: "{sensor} is not a part of the catalogue", es: "{sensor} no es una pieza del catálogo" },
  "no-register-model": { en: "{sensor} has no register model in sim-core", es: "{sensor} no tiene modelo de registros en sim-core" },
  "unknown-magnitude": { en: "{sensor} has no magnitude {name}; it has {known}", es: "El {sensor} no tiene la magnitud {name}; tiene {known}" },
  "wrong-unit": { en: "{name} is in {unit}, not {given}", es: "{name} va en {unit}, no en {given}" },
  "unknown-register": { en: "{sensor}'s register model has no {register}; it has {known}", es: "El modelo de registros del {sensor} no tiene {register}; tiene {known}" },
  "calibration-missing": { en: "There is no calibration file {file}", es: "No existe el archivo de calibración {file}" },
  "calibration-invalid": { en: "{file} is not a valid calibration: {detail}", es: "{file} no es una calibración válida: {detail}" },
  "calibration-other-chip": { en: "{file} is the calibration of {sensor} {chip}, not of this model's {expected}", es: "{file} es la calibración de {sensor} {chip}, no la de este modelo ({expected})" },
  "calibration-unused": { en: "{sensor}'s register model does not take a calibration", es: "El modelo de registros del {sensor} no usa calibración" },
  "license-not-spdx": { en: "{license} is not one of the SPDX licences the packs take ({known})", es: "{license} no es una de las licencias SPDX que aceptan los packs ({known})" },
  "author-email": { en: "Authors are names only: {author} looks like an e-mail address", es: "Los autores van solo con su nombre: {author} parece un correo" },
  "csv-missing": { en: "There is no {file} in the model's folder", es: "No está {file} en la carpeta del modelo" },
  "csv-too-large": { en: "{file} weighs {size} MB; a replay takes 2 MB at most", es: "{file} pesa {size} MB; una reproducción acepta 2 MB como máximo" },
  "csv-no-time": { en: "{file} must start with the column t_s", es: "{file} debe empezar con la columna t_s" },
  "csv-column-missing": { en: "{file} has no column {column}", es: "{file} no tiene la columna {column}" },
  "csv-not-numeric": { en: "{file}, line {line}: {column} is not a number", es: "{file}, línea {line}: {column} no es un número" },
  "csv-time-backwards": { en: "{file}, line {line}: t_s goes back", es: "{file}, línea {line}: t_s retrocede" },
  "params-missing": { en: "No parameters for {name}", es: "Faltan los parámetros de {name}" },
  "params-unknown": { en: "Parameters for {name}, which is not one of the model's magnitudes", es: "Hay parámetros para {name}, que no es una magnitud del modelo" },
  "table-width": { en: "Each point is [x, then one value per magnitude]: {expected} numbers, not {given}", es: "Cada punto es [x y un valor por magnitud]: {expected} números, no {given}" },
  "table-not-rising": { en: "The table's x must rise: point {index}", es: "La x de la tabla debe crecer: punto {index}" },
  "metrics-invalid": { en: "metricas.json: {detail}", es: "metricas.json: {detail}" },
  "metrics-unknown": { en: "metricas.json judges {name}, which is not one of the model's magnitudes", es: "metricas.json evalúa {name}, que no es una magnitud del modelo" },
};

function fill(text: string, params: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/g, (all, key: string) => (params[key] === undefined ? all : String(params[key])));
}

function issue(code: string, field: string, params: Record<string, string | number> = {}): ModelIssue {
  const m = MESSAGES[code] ?? { en: code, es: code };
  return { code, field, params, message: { en: fill(m.en, params), es: fill(m.es, params) } };
}

/** A capture's CSV: header and numeric rows, empty lines skipped. */
export function parseNumericCsv(text: string): { columns: string[]; rows: number[][]; bad?: { line: number; column: string } } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const columns = (lines[0] ?? "").split(",").map((c) => c.trim());
  const rows: number[][] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (!line.trim()) continue;
    const cells = line.split(",");
    const row: number[] = [];
    for (let c = 0; c < columns.length; c++) {
      const v = Number(cells[c]);
      if (cells[c] === undefined || cells[c]?.trim() === "" || !Number.isFinite(v)) return { columns, rows, bad: { line: i + 1, column: columns[c] ?? "?" } };
      row.push(v);
    }
    rows.push(row);
  }
  return { columns, rows };
}

/** The magnitudes' parameters, whichever of the two shapes the file used. */
export function modelParamsByMagnitude<T extends object>(params: Readonly<Record<string, unknown>>): Readonly<Record<string, T>> {
  const nested = params["magnitudes"];
  if (nested && typeof nested === "object") return nested as Record<string, T>;
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(params)) if (v && typeof v === "object") out[k] = v as T;
  return out;
}

/** The authors' rule shared with the board kits: names only. */
export const looksLikeEmail = (s: string) => s.includes("@");

export function validateSensorModel(input: ModelInput): { issues: ModelIssue[]; model?: SensorModelFile } {
  const issues: ModelIssue[] = [];
  const parsed = SensorModelSchema.safeParse(input.model);
  if (!parsed.success) {
    for (const e of parsed.error.issues) {
      const field = e.path.join(".") || "model.json";
      const value = e.path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<PropertyKey, unknown>)[k] : undefined), input.model);
      const email = field.startsWith("origen.autores.") && typeof value === "string" && looksLikeEmail(value);
      issues.push(email ? issue("author-email", field, { author: value }) : issue("schema", field, { field, detail: e.message }));
    }
    return { issues };
  }
  const model = parsed.data;
  if (model.id !== input.folder) issues.push(issue("id-folder", "id", { id: model.id, folder: input.folder }));
  if (model.sensor !== input.sensorFolder) issues.push(issue("sensor-folder", "sensor", { sensor: model.sensor, folder: input.sensorFolder }));
  if (!input.catalog.has(model.sensor)) issues.push(issue("unknown-sensor", "sensor", { sensor: model.sensor }));
  const channels = input.channels.get(model.sensor);
  if (!channels) issues.push(issue("no-register-model", "sensor", { sensor: model.sensor }));

  // Magnitudes and registers, against sim-core.
  if (channels) {
    const known = channels.magnitudes.map((m) => m.name);
    model.magnitudes.forEach((m, i) => {
      const spec = channels.magnitudes.find((c) => c.name === m.nombre);
      if (!spec) issues.push(issue("unknown-magnitude", `magnitudes.${i}.nombre`, { sensor: model.sensor, name: m.nombre, known: known.join(", ") }));
      else if (spec.unit !== m.unidad && !spec.units?.includes(m.unidad))
        issues.push(issue("wrong-unit", `magnitudes.${i}.unidad`, { name: m.nombre, unit: spec.unit, given: m.unidad }));
      if (m.registro !== undefined && !channels.registers.includes(m.registro))
        issues.push(issue("unknown-register", `magnitudes.${i}.registro`, { sensor: model.sensor, register: m.registro, known: channels.registers.join(", ") }));
    });
  }

  // Calibration: a file of the sensor's folder, for this sensor and chip.
  if (model.calibracion !== null) {
    const raw = input.calibrations[model.calibracion];
    if (channels && !channels.calibrated) issues.push(issue("calibration-unused", "calibracion", { sensor: model.sensor }));
    if (raw === undefined) issues.push(issue("calibration-missing", "calibracion", { file: model.calibracion }));
    else {
      const cal = CalibrationSchema.safeParse(raw);
      if (!cal.success)
        issues.push(issue("calibration-invalid", "calibracion", { file: model.calibracion, detail: cal.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ") }));
      else if (cal.data.sensor !== model.sensor || cal.data.chip !== model.origen.chip)
        issues.push(issue("calibration-other-chip", "calibracion", { file: model.calibracion, sensor: cal.data.sensor, chip: cal.data.chip, expected: `${model.sensor} ${model.origen.chip}` }));
    }
  }

  // Licence and authors.
  if (!(SPDX_LICENSES as readonly string[]).includes(model.origen.licencia))
    issues.push(issue("license-not-spdx", "origen.licencia", { license: model.origen.licencia, known: SPDX_LICENSES.join(", ") }));

  // The type's own parameters.
  const names = model.magnitudes.map((m) => m.nombre);
  if (model.tipo === "reproduccion") checkReplay(model.parametros, model.magnitudes, input.files, issues);
  if (model.tipo === "ruido-deriva" || model.tipo === "respuesta") {
    const per = modelParamsByMagnitude(model.parametros as Record<string, unknown>);
    for (const n of names) if (!per[n]) issues.push(issue("params-missing", `parametros.${n}`, { name: n }));
    for (const n of Object.keys(per)) if (!names.includes(n)) issues.push(issue("params-unknown", `parametros.${n}`, { name: n }));
  }
  if (model.tipo === "tabla") {
    model.parametros.puntos.forEach((p, i) => {
      if (p.length !== names.length + 1) issues.push(issue("table-width", `parametros.puntos.${i}`, { expected: names.length + 1, given: p.length }));
      const prev = model.parametros.puntos[i - 1];
      if (prev && (p[0] ?? 0) <= (prev[0] ?? 0)) issues.push(issue("table-not-rising", `parametros.puntos.${i}`, { index: i }));
    });
  }

  // metricas.json, when there is one.
  const metrics = input.files["metricas.json"]?.text;
  if (metrics !== undefined) {
    let json: unknown;
    try {
      json = JSON.parse(metrics);
    } catch (e) {
      json = undefined;
      issues.push(issue("metrics-invalid", "metricas.json", { detail: (e as Error).message }));
    }
    if (json !== undefined) {
      const m = ModelMetricsSchema.safeParse(json);
      if (!m.success) issues.push(issue("metrics-invalid", "metricas.json", { detail: m.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ") }));
      else for (const n of Object.keys(m.data.por_magnitud)) if (!names.includes(n)) issues.push(issue("metrics-unknown", "metricas.json", { name: n }));
    }
  }
  return { issues, model };
}

function checkReplay(
  params: z.infer<typeof ReplayParamsSchema>,
  magnitudes: readonly Magnitude[],
  files: ModelInput["files"],
  issues: ModelIssue[],
): void {
  const file = files[params.archivo];
  if (!file) {
    issues.push(issue("csv-missing", "parametros.archivo", { file: params.archivo }));
    return;
  }
  if (file.size > MODEL_CSV_MAX_BYTES) {
    issues.push(issue("csv-too-large", "parametros.archivo", { file: params.archivo, size: (file.size / 1024 / 1024).toFixed(1) }));
    return;
  }
  if (file.text === undefined) return;
  const { columns, rows, bad } = parseNumericCsv(file.text);
  if (columns[0] !== "t_s") issues.push(issue("csv-no-time", "parametros.archivo", { file: params.archivo }));
  for (const c of params.columnas) if (!columns.includes(c)) issues.push(issue("csv-column-missing", "parametros.columnas", { file: params.archivo, column: c }));
  for (const m of magnitudes) {
    const col = replayColumn(m, params.columnas);
    if (!col) issues.push(issue("csv-column-missing", "parametros.columnas", { file: params.archivo, column: m.columna ?? m.nombre }));
  }
  if (bad) issues.push(issue("csv-not-numeric", "parametros.archivo", { file: params.archivo, line: bad.line, column: bad.column }));
  for (let i = 1; i < rows.length; i++)
    if ((rows[i]?.[0] ?? 0) < (rows[i - 1]?.[0] ?? 0)) {
      issues.push(issue("csv-time-backwards", "parametros.archivo", { file: params.archivo, line: i + 2 }));
      break;
    }
}

/** The column a replayed magnitude reads: its `columna`, its name, or the first `<name>_…` column that is not its register. */
export function replayColumn(m: Magnitude, columns: readonly string[]): string | undefined {
  if (m.columna) return columns.includes(m.columna) ? m.columna : undefined;
  if (columns.includes(m.nombre)) return m.nombre;
  return columns.find((c) => c.startsWith(`${m.nombre}_`) && c !== m.registro);
}
