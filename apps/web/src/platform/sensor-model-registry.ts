// Etapa 17.2: the sensor models (packs/components/<sensor>/models/<id>/), validated once at
// start-up against the catalogue and sim-core's register models, with their metrics and their
// chip's calibration. A replay's data.csv is fetched only when the model is chosen.
import {
  type Calibration,
  CalibrationSchema,
  type ModelMetrics,
  ModelMetricsSchema,
  type ModelVerdict,
  type SensorModelFile,
  validateSensorModel,
} from "@firmlab/pack-schema/sensor-model";
import { channelMap, modelScenario } from "@firmlab/sim-core/sensors";
import { MODULES } from "./module-registry";

const ROOT = "../../../../packs/components/";
const MODELS = import.meta.glob<unknown>("../../../../packs/components/*/models/*/model.json", { eager: true, import: "default" });
const METRICS = import.meta.glob<unknown>("../../../../packs/components/*/models/*/metricas.json", { eager: true, import: "default" });
const CALIBRATIONS = import.meta.glob<unknown>("../../../../packs/components/*/calibracion/*.json", { eager: true, import: "default" });
const CSVS = import.meta.glob<string>("../../../../packs/components/*/models/*/*.csv", { query: "?raw", import: "default" });

export interface LoadedSensorModel {
  readonly model: SensorModelFile;
  /** The scenario (contract §5.1): the model's, or its first capture's folder. */
  readonly scenario: string | null;
  readonly metrics: ModelMetrics | null;
  /** The verdict of its metrics; null when nobody measured it (the synthetic ones). */
  readonly verdict: ModelVerdict | null;
  readonly calibration: Calibration | null;
  readonly synthetic: boolean;
  /** A replay's CSV text, fetched on demand; null for the other types. */
  readonly loadCsv: (() => Promise<string>) | null;
}

/** "packs/components/<sensor>/models/<id>/<file>" → { sensor, folder, file }. */
function where(path: string): { sensor: string; folder: string; file: string } {
  const [sensor = "", , folder = "", file = ""] = path.slice(ROOT.length).split("/");
  return { sensor, folder, file };
}

export interface RegistrySources {
  readonly models: Readonly<Record<string, unknown>>;
  readonly metrics: Readonly<Record<string, unknown>>;
  readonly calibrations: Readonly<Record<string, unknown>>;
  readonly csvs: Readonly<Record<string, () => Promise<string>>>;
  readonly catalog: ReadonlySet<string>;
}

/** Every model, checked; a model with a problem stops the start-up (as every other pack does). */
export function loadSensorModels(src: RegistrySources): ReadonlyMap<string, LoadedSensorModel> {
  const channels = channelMap();
  const out = new Map<string, LoadedSensorModel>();
  for (const [path, json] of Object.entries(src.models)) {
    const { sensor, folder } = where(path);
    const dir = path.slice(0, path.lastIndexOf("/") + 1);
    const metricsPath = `${dir}metricas.json`;
    const files: Record<string, { size: number; text?: string }> = {};
    for (const csv of Object.keys(src.csvs)) if (csv.startsWith(dir)) files[csv.slice(dir.length)] = { size: 0 };
    const metricsJson = src.metrics[metricsPath];
    if (metricsJson !== undefined) {
      const text = JSON.stringify(metricsJson);
      files["metricas.json"] = { size: text.length, text };
    }
    const calibrations: Record<string, unknown> = {};
    for (const [p, cal] of Object.entries(src.calibrations))
      if (p.startsWith(`${ROOT}${sensor}/`)) calibrations[p.slice(`${ROOT}${sensor}/`.length)] = cal;
    const { issues, model } = validateSensorModel({ folder, sensorFolder: sensor, model: json, files, calibrations, catalog: src.catalog, channels });
    if (issues.length || !model) throw new Error(`Invalid sensor model ${path}:\n${issues.map((i) => `- ${i.message.en}`).join("\n")}`);
    const metrics = metricsJson === undefined ? null : ModelMetricsSchema.parse(metricsJson);
    const calibration = model.calibracion === null ? null : CalibrationSchema.parse(calibrations[model.calibracion]);
    const csv = model.tipo === "reproduccion" ? src.csvs[`${dir}${model.parametros.archivo}`] : undefined;
    out.set(model.id, {
      model,
      scenario: modelScenario(model),
      metrics,
      verdict: metrics?.veredicto ?? null,
      calibration,
      synthetic: model.sintetico === true,
      loadCsv: csv ?? null,
    });
  }
  return out;
}

export const SENSOR_MODELS = loadSensorModels({
  models: MODELS,
  metrics: METRICS,
  calibrations: CALIBRATIONS,
  csvs: CSVS,
  catalog: new Set(MODULES.keys()),
});

const TYPE_ORDER = ["reproduccion", "ruido-deriva", "respuesta", "tabla"];
const VERDICT_ORDER = ["bueno", "aceptable", "pobre"];

/** Measured models first (best verdict first), then the synthetic ones; by type inside. */
export function sortModels(models: readonly LoadedSensorModel[]): LoadedSensorModel[] {
  const rank = (m: LoadedSensorModel) => (m.synthetic ? 10 : m.verdict ? VERDICT_ORDER.indexOf(m.verdict) : 5);
  return [...models].sort(
    (a, b) => rank(a) - rank(b) || TYPE_ORDER.indexOf(a.model.tipo) - TYPE_ORDER.indexOf(b.model.tipo) || a.model.id.localeCompare(b.model.id),
  );
}

/** A sensor's models, in the order the picker lists them. */
export const modelsFor = (sensor: string): readonly LoadedSensorModel[] =>
  sortModels([...SENSOR_MODELS.values()].filter((m) => m.model.sensor === sensor));

export const getSensorModel = (id: string): LoadedSensorModel | undefined => SENSOR_MODELS.get(id);
