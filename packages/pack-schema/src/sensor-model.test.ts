import { describe, expect, it } from "vitest";
import {
  CaptureMetaSchema,
  MODEL_CSV_MAX_BYTES,
  type ModelInput,
  ModelMetricsSchema,
  modelParamsByMagnitude,
  replayColumn,
  type SensorChannels,
  validateSensorModel,
} from "./sensor-model.ts";

// Etapa 17.2: the sensor model format (contract §5.2–5.5) and its checks, each with a code and a
// message in English and Spanish.

const channels = new Map<string, SensorChannels>([
  [
    "bmi270",
    {
      magnitudes: [
        { name: "acc_x", unit: "g" },
        { name: "acc_z", unit: "g" },
      ],
      registers: ["acc_x_raw", "acc_z_raw"],
      calibrated: false,
    },
  ],
  ["bme688", { magnitudes: [{ name: "temp", unit: "°C", units: ["degC"] }], registers: ["adc_temp"], calibrated: true }],
]);

const noise = {
  formato: 1,
  id: "bmi270-quieto-chip-a",
  sensor: "bmi270",
  tipo: "ruido-deriva",
  nombre: { es: "BMI270 quieto (IM‑V2, chip A)", en: "BMI270 at rest (IM‑V2, chip A)" },
  descripcion: { es: "…", en: "…" },
  origen: { placa: "im-v2", chip: "chip-a", capturas: ["capturas/quieto/s01"], autores: ["Luciano Radrigan"], licencia: "CC-BY-4.0" },
  magnitudes: [{ nombre: "acc_x", unidad: "g", registro: "acc_x_raw", escala_lsb_por_unidad: 4096 }],
  calibracion: null,
  parametros: { acc_x: { sesgo: 0.001, ruido_blanco_sd: 0.002, ar1_phi: 0.1, paseo_aleatorio_sd: 0.0001 } },
};

const input = (model: unknown, extra: Partial<ModelInput> = {}): ModelInput => ({
  folder: (model as { id?: string }).id ?? "x",
  sensorFolder: (model as { sensor?: string }).sensor ?? "x",
  model,
  files: {},
  calibrations: {},
  catalog: new Set(["bmi270", "bme688", "bmm350"]),
  channels,
  ...extra,
});
const codes = (i: ModelInput) => validateSensorModel(i).issues.map((x) => x.code);

describe("sensor models (Etapa 17.2)", () => {
  it("takes the contract's example as written, parameters per magnitude", () => {
    const { issues, model } = validateSensorModel(input(noise));
    expect(issues).toEqual([]);
    expect(modelParamsByMagnitude(model?.parametros as Record<string, unknown>)).toHaveProperty("acc_x.ar1_phi", 0.1);
  });

  it("also takes the parameters under magnitudes, with the sample rate beside them", () => {
    const m = { ...noise, parametros: { frecuencia_hz: 100, magnitudes: noise.parametros } };
    expect(codes(input(m))).toEqual([]);
  });

  it("names each problem with a code and a message in both languages", () => {
    const bad = {
      ...noise,
      sensor: "bmx999",
      origen: { ...noise.origen, licencia: "Propietaria" },
      magnitudes: [{ nombre: "acc_q", unidad: "g", registro: "acc_q_raw" }],
    };
    const { issues } = validateSensorModel(input(bad, { sensorFolder: "bmx999" }));
    expect(issues.map((i) => i.code)).toEqual(expect.arrayContaining(["unknown-sensor", "no-register-model", "license-not-spdx"]));
    for (const i of issues) {
      expect(i.message.en.length).toBeGreaterThan(5);
      expect(i.message.es).not.toBe(i.message.en);
    }
  });

  it("checks each magnitude and register against the sensor's register model", () => {
    const bad = { ...noise, magnitudes: [{ nombre: "acc_q", unidad: "g" }, { nombre: "acc_x", unidad: "m/s2", registro: "acc_w_raw" }] };
    expect(codes(input(bad))).toEqual(expect.arrayContaining(["unknown-magnitude", "wrong-unit", "unknown-register", "params-missing"]));
  });

  it("refuses authors with an e-mail address, as the board kits do", () => {
    const bad = { ...noise, origen: { ...noise.origen, autores: ["ana@example.org"] } };
    const { issues } = validateSensorModel(input(bad));
    expect(issues.map((i) => i.code)).toEqual(["author-email"]);
    expect(issues[0]?.message.es).toMatch(/ana@example.org/);
  });

  it("wants the model in its own folder, under its sensor's", () => {
    expect(codes(input(noise, { folder: "otro", sensorFolder: "bme688" }))).toEqual(["id-folder", "sensor-folder"]);
  });

  describe("calibration", () => {
    const withCal = {
      ...noise,
      id: "bme688-reposo",
      sensor: "bme688",
      magnitudes: [{ nombre: "temp", unidad: "°C", registro: "adc_temp" }],
      calibracion: "calibracion/chip-a.json",
      parametros: { temp: { sesgo: 0, ruido_blanco_sd: 0.01, ar1_phi: 0.5, paseo_aleatorio_sd: 0.001 } },
    };
    it("points at a valid file of the same chip", () => {
      const cal = { formato: 1, sensor: "bme688", chip: "chip-a", fuente: "nvm", crudo: [{ inicio: "0x8a", ancho_bits: 8, hex: "0c 00" }], coeficientes: { t2: 12 } };
      expect(codes(input(withCal, { calibrations: { "calibracion/chip-a.json": cal } }))).toEqual([]);
      expect(codes(input(withCal))).toEqual(["calibration-missing"]);
      expect(codes(input(withCal, { calibrations: { "calibracion/chip-a.json": { formato: 1, sensor: "bme688", chip: "chip-a" } } }))).toEqual([
        "calibration-invalid",
      ]);
      expect(codes(input(withCal, { calibrations: { "calibracion/chip-a.json": { ...cal, chip: "chip-b" } } }))).toEqual(["calibration-other-chip"]);
    });
    it("is refused by a sensor whose register model takes none", () => {
      const m = { ...noise, calibracion: "calibracion/chip-a.json" };
      const cal = { formato: 1, sensor: "bmi270", chip: "chip-a", fuente: "nvm", crudo: [{ inicio: "0x00", ancho_bits: 8, hex: "01" }], coeficientes: { x: 1 } };
      expect(codes(input(m, { calibrations: { "calibracion/chip-a.json": cal } }))).toEqual(["calibration-unused"]);
    });
  });

  describe("a replay", () => {
    const replay = {
      ...noise,
      id: "bmi270-agitar",
      tipo: "reproduccion",
      magnitudes: [
        { nombre: "acc_x", unidad: "g", registro: "acc_x_raw" },
        { nombre: "acc_z", unidad: "g", registro: "acc_z_raw" },
      ],
      parametros: { archivo: "data.csv", columnas: ["t_s", "acc_x_raw", "acc_x_g", "acc_z_g"], bucle: true },
    };
    const csv = "t_s,acc_x_raw,acc_x_g,acc_z_g\n0,41,0.01,1.0\n0.01,45,0.011,0.99\n";
    const file = (text: string, size = text.length) => ({ "data.csv": { size, text } });

    it("has its data.csv with the declared columns, t_s first", () => {
      expect(codes(input(replay, { files: file(csv) }))).toEqual([]);
      expect(codes(input(replay))).toEqual(["csv-missing"]);
      expect(codes(input(replay, { files: file(csv.replace("acc_z_g", "acc_z_ms2")) }))).toEqual(["csv-column-missing"]);
      expect(codes(input(replay, { files: file(`acc_x_raw,t_s,acc_x_g,acc_z_g\n1,0,0,1\n`) }))).toEqual(["csv-no-time"]);
      expect(codes(input(replay, { files: file(`${csv}0.005,1,x,1\n`) }))).toEqual(["csv-not-numeric"]);
      expect(codes(input(replay, { files: file(`${csv}0.005,1,0,1\n`) }))).toEqual(["csv-time-backwards"]);
    });

    it("weighs 2 MB at most", () => {
      const { issues } = validateSensorModel(input(replay, { files: file(csv, MODEL_CSV_MAX_BYTES + 1) }));
      expect(issues.map((i) => i.code)).toEqual(["csv-too-large"]);
      expect(issues[0]?.message.es).toMatch(/2 MB/);
    });

    it("finds each magnitude's column: its own, its name, or <name>_… that is not the register", () => {
      expect(replayColumn({ nombre: "acc_x", unidad: "g", registro: "acc_x_raw" }, ["t_s", "acc_x_raw", "acc_x_g"])).toBe("acc_x_g");
      expect(replayColumn({ nombre: "temp", unidad: "°C" }, ["t_s", "temp"])).toBe("temp");
      expect(replayColumn({ nombre: "temp", unidad: "°C", columna: "t_c" }, ["t_s", "temp"])).toBeUndefined();
    });
  });

  it("a table has one value per magnitude in each point, x rising", () => {
    const table = {
      ...noise,
      id: "t",
      tipo: "tabla",
      magnitudes: [
        { nombre: "acc_x", unidad: "g" },
        { nombre: "acc_z", unidad: "g" },
      ],
      parametros: { entrada: { nombre: "angulo", unidad: "deg" }, puntos: [[0, 0, 1], [90, 1], [45, 0.7, 0.7]] },
    };
    expect(codes(input(table, { folder: "t" }))).toEqual(["table-width", "table-not-rising"]);
  });

  it("reads metricas.json and the capture's meta.json as the contract writes them", () => {
    const metrics = {
      validado_con: ["capturas/quieto/s02"],
      por_magnitud: { acc_x: { error_medio: 0.0004, rmse: 0.0021, razon_sd: 0.97, razon_allan_1s: 1.05 } },
      veredicto: "bueno",
      notas: "…",
    };
    expect(ModelMetricsSchema.safeParse(metrics).success).toBe(true);
    const text = JSON.stringify(metrics);
    expect(codes(input(noise, { files: { "metricas.json": { size: text.length, text } } }))).toEqual([]);
    const other = JSON.stringify({ ...metrics, por_magnitud: { gyr_q: metrics.por_magnitud.acc_x }, veredicto: "excelente" });
    expect(codes(input(noise, { files: { "metricas.json": { size: other.length, text: other } } }))).toEqual(["metrics-invalid"]);

    const meta = {
      formato: 1,
      sensor: "bmi270",
      escenario: "quieto",
      chip: "chip-a",
      placa: "im-v2",
      fecha: "2026-12-14T10:30:00-03:00",
      duracion_s: 1200,
      frecuencia_hz: 100,
      config: { acc_rango_g: 8, gyr_rango_dps: 500, odr_hz: 100 },
      condiciones: "sobre la mesa de madera, sin vibración, ~22 °C",
      autores: ["Luciano Radrigan"],
      licencia: "CC-BY-4.0",
      columnas: { t_s: "s", acc_x_raw: "LSB", acc_x_g: "g" },
    };
    expect(CaptureMetaSchema.safeParse(meta).success).toBe(true);
    expect(CaptureMetaSchema.safeParse({ ...meta, autores: ["a@b.cl"] }).success).toBe(false);
  });
});
