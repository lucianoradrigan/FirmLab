import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { conversionVerdict, SensorTimingSchema, statisticalVerdict, timingVerdict, worstFidelity } from "./sensor-fidelity.ts";
import { blockValues, CalibrationSchema, calibrationBlocks, calibrationRegisters, ModelMetricsSchema } from "./sensor-model.ts";

// Etapa 18.2: contract v2 (decisions D1–D3): the calibration file, the timing file and the verdict.

const components = new URL("../../../packs/components/", import.meta.url);
const json = (rel: string): unknown => JSON.parse(readFileSync(new URL(rel, components), "utf8"));

describe("the verdict v1 (D2)", () => {
  it("a conversion is good exactly or within 1 LSB, and poor beyond", () => {
    expect(conversionVerdict(0)).toBe("bueno");
    expect(conversionVerdict(1)).toBe("bueno");
    expect(conversionVerdict(-1)).toBe("bueno");
    expect(conversionVerdict(1.5)).toBe("pobre");
  });

  it("a statistical model: the mean error against sd_real, the SD ratio and, on an IMU, Allan's", () => {
    const good = { error_medio: 0.05, razon_sd: 1.1, razon_allan_1s: 1.3, sd_real: 1 };
    expect(statisticalVerdict(good, { imu: true })).toBe("bueno");
    // The margins' edges are inside.
    expect(statisticalVerdict({ error_medio: -0.1, razon_sd: 0.8, razon_allan_1s: 0.7, sd_real: 1 }, { imu: true })).toBe("bueno");
    expect(statisticalVerdict({ ...good, razon_sd: 1.25 }, { imu: true })).toBe("bueno");
    // Twice each margin: acceptable.
    expect(statisticalVerdict({ ...good, error_medio: 0.15 }, { imu: true })).toBe("aceptable");
    expect(statisticalVerdict({ ...good, razon_sd: 1.5 }, { imu: true })).toBe("aceptable");
    expect(statisticalVerdict({ ...good, razon_sd: 0.6 }, { imu: true })).toBe("aceptable");
    expect(statisticalVerdict({ ...good, razon_allan_1s: 1.8 }, { imu: true })).toBe("aceptable");
    expect(statisticalVerdict({ ...good, razon_allan_1s: 0.4 }, { imu: true })).toBe("aceptable");
    // Beyond: poor.
    expect(statisticalVerdict({ ...good, error_medio: 0.21 }, { imu: true })).toBe("pobre");
    expect(statisticalVerdict({ ...good, razon_sd: 1.51 }, { imu: true })).toBe("pobre");
    expect(statisticalVerdict({ ...good, razon_allan_1s: 1.81 }, { imu: true })).toBe("pobre");
  });

  it("Allan's ratio counts only on an IMU, and a missing ratio is not judged", () => {
    expect(statisticalVerdict({ error_medio: 0, razon_sd: 1, razon_allan_1s: 3, sd_real: 1 }, { imu: false })).toBe("bueno");
    expect(statisticalVerdict({ error_medio: 0, sd_real: 1 }, { imu: true })).toBe("bueno");
  });

  it("timing: within ±10 % good, ±25 % acceptable", () => {
    expect(timingVerdict(100, 110)).toBe("bueno");
    expect(timingVerdict(100, 90)).toBe("bueno");
    expect(timingVerdict(100, 125)).toBe("aceptable");
    expect(timingVerdict(100, 74)).toBe("pobre");
    expect(timingVerdict(0, 0)).toBe("bueno");
  });

  it("a model's verdict is its worst magnitude's", () => {
    expect(worstFidelity(["bueno", "aceptable"])).toBe("aceptable");
    expect(worstFidelity(["bueno", "pobre", "aceptable"])).toBe("pobre");
    expect(worstFidelity(["bueno"])).toBe("bueno");
  });

  it("the measured models' verdict is D2's, from their own metrics", () => {
    for (const sensor of ["bme688", "bmi270", "bmm350"]) {
      for (const id of readdirSync(new URL(`${sensor}/models/`, components)).filter((d) => d.endsWith("-chip-a"))) {
        const m = ModelMetricsSchema.parse(json(`${sensor}/models/${id}/metricas.json`));
        const per = Object.values(m.por_magnitud).map((x) => statisticalVerdict({ ...x, sd_real: x.sd_real ?? Number.NaN }, { imu: sensor === "bmi270" }));
        expect(m.veredicto, id).toBe(worstFidelity(per));
      }
    }
  });
});

describe("the calibration file v1 (D1)", () => {
  it("keeps the values as read, with their first address, and gives them back", () => {
    const blocks = calibrationBlocks({ 0x8a: 0x77, 0x8b: 0x64, 0xe1: 0x3f, 0x00: 0x1a }, 8);
    expect(blocks).toEqual([
      { inicio: "0x00", ancho_bits: 8, hex: "1a" },
      { inicio: "0x8a", ancho_bits: 8, hex: "77 64" },
      { inicio: "0xe1", ancho_bits: 8, hex: "3f" },
    ]);
    expect(blockValues(blocks[1] ?? { inicio: "0x00", ancho_bits: 8, hex: "00" })).toEqual([0x77, 0x64]);
    expect(calibrationRegisters({ fuente: "nvm", crudo: blocks }).registros).toEqual({ "0x00": 0x1a, "0x8a": 0x77, "0x8b": 0x64, "0xe1": 0x3f });
    const otp = calibrationRegisters({ fuente: "otp", crudo: calibrationBlocks({ 0x0d: 0x12fe, 0x0e: 0xff3f }, 16) }).otp ?? [];
    expect(otp).toHaveLength(32);
    expect([otp[0x0c], otp[0x0d], otp[0x0e]]).toEqual([0, 0x12fe, 0xff3f]);
  });

  it("refuses a file without crudo or coefficients, an unknown source and a block of the wrong width", () => {
    const ok = { formato: 1, sensor: "bme688", chip: "chip-a", fuente: "nvm", crudo: [{ inicio: "0x8a", ancho_bits: 8, hex: "77 64" }], coeficientes: { t2: 25719 } };
    expect(CalibrationSchema.safeParse(ok).success).toBe(true);
    expect(CalibrationSchema.safeParse({ ...ok, crudo: [] }).success).toBe(false);
    expect(CalibrationSchema.safeParse({ ...ok, coeficientes: undefined }).success).toBe(false);
    expect(CalibrationSchema.safeParse({ ...ok, fuente: "flash" }).success).toBe(false);
    expect(CalibrationSchema.safeParse({ ...ok, fuente: "otp" }).success).toBe(false);
    expect(CalibrationSchema.safeParse({ ...ok, crudo: [{ inicio: "0x8a", ancho_bits: 8, hex: "7g" }] }).success).toBe(false);
    // The old shape (registros by address) is no longer a calibration file.
    expect(CalibrationSchema.safeParse({ formato: 1, sensor: "bme688", chip: "chip-a", registros: { "0x8a": 1 } }).success).toBe(false);
  });

  it("every calibration in the packs is valid", () => {
    for (const sensor of ["bme688", "bmm350"])
      for (const f of readdirSync(new URL(`${sensor}/calibracion/`, components))) {
        const r = CalibrationSchema.safeParse(json(`${sensor}/calibracion/${f}`));
        expect(r.success, `${sensor}/${f}: ${r.error?.message ?? ""}`).toBe(true);
      }
  });
});

describe("the timing file (contract v2)", () => {
  const step = { id: "reset_a_respuesta", que: "…", mediana_ms: 1.8, p10_ms: 1.7, p90_ms: 1.9, n: 10, condiciones: { bus_hz: 400000 }, nack: true, borra_al_leer: false };
  const file = { formato: 2, sensor: "bmi270", chip: "chip-a", placa: "im-v2", fecha: "2026-12-15T03:00:00-03:00", metodo: "…", pasos: [step], autores: ["Luciano Radrigan"], licencia: "CC-BY-4.0" };

  it("takes a valid file and refuses a disordered percentile, a repeated step and an e-mail", () => {
    expect(SensorTimingSchema.safeParse(file).success).toBe(true);
    expect(SensorTimingSchema.safeParse({ ...file, pasos: [{ ...step, p10_ms: 2 }] }).success).toBe(false);
    expect(SensorTimingSchema.safeParse({ ...file, pasos: [step, step] }).success).toBe(false);
    expect(SensorTimingSchema.safeParse({ ...file, pasos: [{ ...step, condiciones: {} }] }).success).toBe(false);
    expect(SensorTimingSchema.safeParse({ ...file, autores: ["a@b.c"] }).success).toBe(false);
    expect(SensorTimingSchema.safeParse({ ...file, formato: 1 }).success).toBe(false);
  });

  it("the bench's files are valid, CC-BY with attribution, and carry no device identifiers", () => {
    for (const sensor of ["bme688", "bmi270", "bmm350"]) {
      const text = readFileSync(new URL(`${sensor}/timing/chip-a.json`, components), "utf8");
      const r = SensorTimingSchema.safeParse(JSON.parse(text));
      expect(r.success, `${sensor}: ${r.error?.message ?? ""}`).toBe(true);
      expect(r.data?.licencia).toBe("CC-BY-4.0");
      expect(r.data?.atribucion).toMatch(/IM-V2 de InertialMetrics/);
      expect(text).not.toMatch(/([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}|by-id|ttyACM|ttyUSB|serial/i);
    }
  });
});
