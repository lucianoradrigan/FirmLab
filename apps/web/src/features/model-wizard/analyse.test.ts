import { CaptureMetaSchema, ModelMetricsSchema, SensorModelSchema } from "@firmlab/pack-schema/sensor-model";
import { seededGaussian } from "@firmlab/sim-core/sensors";
import { describe, expect, it } from "vitest";
import { analyse, privateText, type WizardForm } from "./analyse";

// Etapa 17.6: the wizard's capture → model, fitted, validated on a held-out part, and the
// contract's files.

const g = seededGaussian(11);
function csvOf(columns: string[], rows: number, row: (i: number) => number[]): string {
  return [columns.join(","), ...Array.from({ length: rows }, (_, i) => row(i).map((v) => Number(v.toFixed(5))).join(","))].join("\n");
}

const base: WizardForm = {
  sensor: "bme688",
  kind: "ruido-deriva",
  scenario: "reposo",
  scenarioText: "",
  board: "im-v2",
  chip: "chip-a",
  date: "2026-12-14T10:30:00-03:00",
  conditions: "sobre la mesa, ~22 °C",
  authors: ["Ada Lovelace"],
  license: "CC-BY-4.0",
  columns: { temp: "temp_c", hum: "hum_pct" },
  input: { column: "", unit: "deg", cyclic: true },
};

const still = csvOf(["t_s", "adc_temp", "temp_c", "hum_pct"], 6000, (i) => [i / 10, 500000 + i, 22 + 0.02 * g(), 45 + 0.1 * g()]);

describe("the model wizard (Etapa 17.6)", () => {
  it("ruido-deriva: the contract's files, valid, and a good verdict for white noise", () => {
    const { problems, analysis } = analyse(still, base);
    expect(problems).toEqual([]);
    if (!analysis) throw new Error("no analysis");
    expect(analysis.id).toBe("bme688-reposo-chip-a");
    expect(Object.keys(analysis.files).sort()).toEqual([
      "bme688/capturas/reposo/s01/data.csv",
      "bme688/capturas/reposo/s01/meta.json",
      "bme688/modelos/bme688-reposo-chip-a/metricas.json",
      "bme688/modelos/bme688-reposo-chip-a/model.json",
    ]);
    const file = (p: string) => JSON.parse(analysis.files[p] ?? "null") as unknown;
    const meta = CaptureMetaSchema.parse(file("bme688/capturas/reposo/s01/meta.json"));
    expect(meta.frecuencia_hz).toBe(10);
    expect(meta.columnas).toEqual({ t_s: "s", adc_temp: "LSB", temp_c: "°C", hum_pct: "%RH" });
    const model = SensorModelSchema.parse(file("bme688/modelos/bme688-reposo-chip-a/model.json"));
    expect(model.tipo).toBe("ruido-deriva");
    expect(model.magnitudes.map((m) => m.nombre)).toEqual(["temp", "hum"]);
    const metrics = ModelMetricsSchema.parse(file("bme688/modelos/bme688-reposo-chip-a/metricas.json"));
    expect(metrics.veredicto).toBe("bueno");
    expect(analysis.split).toEqual({ fit: 4200, check: 1800 });
    expect(analysis.chart[0]?.measured).toHaveLength(1800);
  });

  it("judges a noise model by D2: a held-out part that moved away from the fitted mean is poor", () => {
    // Etapa 20.8. The same white noise, but the last 30 % sits 0.05 °C higher (half a noise SD):
    // the SD and Allan ratios are still right, and D2's mean error (≤ 0.1·sd_real) says poor.
    const shifted = csvOf(["t_s", "adc_temp", "temp_c", "hum_pct"], 6000, (i) => [i / 10, 500000 + i, 22 + (i >= 4200 ? 0.05 : 0) + 0.1 * g(), 45 + 0.1 * g()]);
    const { analysis } = analyse(shifted, base);
    if (!analysis) throw new Error("no analysis");
    const temp = analysis.metrics.temp;
    expect(temp?.sd_real).toBeGreaterThan(0.09);
    expect(temp?.razon_sd).toBeGreaterThan(0.8);
    expect(temp?.razon_sd).toBeLessThan(1.25);
    expect(analysis.verdict).toBe("pobre");
    const metrics = ModelMetricsSchema.parse(JSON.parse(analysis.files["bme688/modelos/bme688-reposo-chip-a/metricas.json"] ?? "null"));
    expect(metrics.notas).toContain("D2");
  });

  it("at rest, D2.1: the same shift passes within the datasheet's tolerance, and not in another scenario", () => {
    // Etapa 21.1. The last 30 % sits 0.05 °C higher; a tolerance of 0.06 °C (module.json) covers it.
    const shifted = csvOf(["t_s", "adc_temp", "temp_c", "hum_pct"], 6000, (i) => [i / 10, 500000 + i, 22 + (i >= 4200 ? 0.05 : 0) + 0.1 * g(), 45 + 0.1 * g()]);
    const atRest = analyse(shifted, base, 1, { temp: 0.06 }).analysis;
    expect(atRest?.verdict).toBe("bueno");
    expect(atRest?.rule).toBe("d2.1");
    expect(atRest?.files["bme688/modelos/bme688-reposo-chip-a/metricas.json"]).toContain("D2.1");
    const warm = analyse(shifted, { ...base, scenario: "encendido-frio" }, 1, { temp: 0.06 }).analysis;
    expect(warm?.verdict).toBe("pobre");
    expect(warm?.rule).toBe("d2");
    // With no tolerance from the datasheet the rule stays D2.
    expect(analyse(still, base, 1, {}).analysis?.rule).toBe("d2");
  });

  it("refuses MAC and IP addresses and e-mails, in the CSV and in the form", () => {
    expect(privateText("aa:bb:cc:dd:ee:ff")).toBe("mac");
    expect(privateText("10.0.0.12")).toBe("ip");
    expect(privateText("ana@example.org")).toBe("email");
    expect(privateText("22.5 °C sobre la mesa")).toBeNull();
    const mac = `${still.split("\n")[0]},mac\n${still.split("\n").slice(1, 30).map((l) => `${l},a4:cf:12:34:56:78`).join("\n")}`;
    expect(analyse(mac, base).problems).toContainEqual({ kind: "private", where: "csv", what: "mac" });
    const header = still.replace("hum_pct", "nodo_10.0.0.7");
    expect(analyse(header, base).problems).toContainEqual({ kind: "private", where: "csv:nodo_10.0.0.7", what: "ip" });
    const form = analyse(still, { ...base, authors: ["Ana <ana@example.org>"], conditions: "red 192.168.1.20" });
    expect(form.analysis).toBeNull();
    expect(form.problems).toEqual(
      expect.arrayContaining([
        { kind: "private", where: "conditions", what: "ip" },
        { kind: "private", where: "authors.0", what: "email" },
      ]),
    );
  });

  it("says what is wrong with a capture or a form", () => {
    expect(analyse("time,temp_c\n0,1", base).problems).toContainEqual({ kind: "no-time" });
    expect(analyse("t_s,temp_c\n0,1\n1,x", base).problems).toContainEqual({ kind: "csv", detail: "temp_c, line 3" });
    expect(analyse(still, { ...base, columns: {} }).problems).toEqual([{ kind: "no-magnitude" }]);
    const bad = analyse(still, { ...base, chip: "Chip A", date: "yesterday", scenario: "mi-escenario" }).problems;
    expect(bad).toEqual(
      expect.arrayContaining([
        { kind: "field", field: "chip" },
        { kind: "field", field: "date" },
        { kind: "field", field: "scenarioText" },
      ]),
    );
  });

  it("respuesta: a blow, fitted and checked on spread samples", () => {
    const csv = csvOf(["t_s", "hum_pct"], 400, (i) => {
      const t = i / 10;
      const u = t - 8;
      const r = u < 0 ? 0 : u < 5 ? 1 - Math.exp(-u / 2) : (1 - Math.exp(-5 / 2)) * Math.exp(-(u - 5) / 2);
      return [t, 45 + 20 * r + 0.05 * g()];
    });
    const { problems, analysis } = analyse(csv, { ...base, kind: "respuesta", scenario: "soplido", columns: { hum: "hum_pct" } });
    expect(problems).toEqual([]);
    expect(analysis?.verdict).toBe("bueno");
    const model = JSON.parse(analysis?.files["bme688/modelos/bme688-soplido-chip-a/model.json"] ?? "{}") as { parametros: { evento: string; magnitudes: { hum: { tau_s: number } } } };
    expect(model.parametros.evento).toBe("soplar");
    expect(model.parametros.magnitudes.hum.tau_s).toBeGreaterThan(1.5);
    expect(model.parametros.magnitudes.hum.tau_s).toBeLessThan(2.6);
  });

  it("tabla: the field against the angle of a horizontal turn", () => {
    const csv = csvOf(["t_s", "angle_deg", "mag_x_ut", "mag_y_ut"], 720, (i) => {
      const a = i / 2;
      return [i / 10, a, 30 * Math.cos((a * Math.PI) / 180) + 0.1 * g(), 30 * Math.sin((a * Math.PI) / 180) + 0.1 * g()];
    });
    const form: WizardForm = { ...base, sensor: "bmm350", kind: "tabla", scenario: "giro-horizontal", columns: { mag_x: "mag_x_ut", mag_y: "mag_y_ut" }, input: { column: "angle_deg", unit: "deg", cyclic: true } };
    const { problems, analysis } = analyse(csv, form);
    expect(problems).toEqual([]);
    expect(analysis?.verdict).toBe("bueno");
    const model = JSON.parse(analysis?.files["bmm350/modelos/bmm350-giro-horizontal-chip-a/model.json"] ?? "{}") as { parametros: { entrada: { nombre: string; ciclica: boolean }; puntos: number[][] } };
    expect(model.parametros.entrada).toMatchObject({ nombre: "angle_deg", ciclica: true });
    expect(model.parametros.puntos[0]).toHaveLength(3);
  });

  it("reproduccion: the capture goes with the model", () => {
    const { analysis } = analyse(still, { ...base, kind: "reproduccion" });
    expect(analysis?.files["bme688/modelos/bme688-reposo-chip-a/data.csv"]).toBe(still);
    const model = JSON.parse(analysis?.files["bme688/modelos/bme688-reposo-chip-a/model.json"] ?? "{}") as { parametros: unknown };
    expect(model.parametros).toEqual({ archivo: "data.csv", columnas: ["temp_c", "hum_pct"], bucle: true });
  });
});
