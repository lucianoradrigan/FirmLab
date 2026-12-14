import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { validateSensorModel } from "@firmlab/pack-schema/sensor-model";
import { channelMap } from "@firmlab/sim-core/sensors";
import { describe, expect, it } from "vitest";
import { MODULES } from "./module-registry";
import { loadSensorModels, modelsFor, SENSOR_MODELS, sortModels } from "./sensor-model-registry";

// Etapa 17.2: the sensor models of packs/components, as the app loads them and as they are on disk.

const components = resolve(__dirname, "../../../../packs/components");
const onDisk = readdirSync(components).flatMap((sensor) => {
  try {
    return readdirSync(resolve(components, sensor, "models")).map((folder) => ({ sensor, folder }));
  } catch {
    return [];
  }
});

describe("the sensor models (Etapa 17.2)", () => {
  it("loads every model folder on disk", () => {
    // Vitest caches transforms by file content: a model added without touching the registry is
    // missed until node_modules/.vitest-cache is deleted (docs/kicad.md, "Caché de Vitest").
    expect([...SENSOR_MODELS.keys()].sort(), "stale Vitest cache? delete node_modules/.vitest-cache").toEqual(
      onDisk.map((m) => m.folder).sort(),
    );
  });

  it.each(onDisk)("$sensor/$folder passes every check, its data.csv read whole", ({ sensor, folder }) => {
    const dir = resolve(components, sensor, "models", folder);
    const files: Record<string, { size: number; text?: string }> = {};
    for (const f of readdirSync(dir)) if (f !== "model.json") files[f] = { size: statSync(resolve(dir, f)).size, text: readFileSync(resolve(dir, f), "utf8") };
    const calibrations: Record<string, unknown> = {};
    try {
      for (const f of readdirSync(resolve(components, sensor, "calibracion")))
        calibrations[`calibracion/${f}`] = JSON.parse(readFileSync(resolve(components, sensor, "calibracion", f), "utf8"));
    } catch {
      // no calibration folder
    }
    const model: unknown = JSON.parse(readFileSync(resolve(dir, "model.json"), "utf8"));
    const { issues } = validateSensorModel({ folder, sensorFolder: sensor, model, files, calibrations, catalog: new Set(MODULES.keys()), channels: channelMap() });
    expect(issues).toEqual([]);
  });

  it("keeps one synthetic model of each type for the BMI270, BME688 and BMM350", () => {
    for (const sensor of ["bmi270", "bme688", "bmm350"]) {
      const models = modelsFor(sensor).filter((m) => m.synthetic);
      expect(models.map((m) => m.model.tipo).sort()).toEqual(["reproduccion", "respuesta", "ruido-deriva", "tabla"]);
      for (const m of models) {
        expect(m.synthetic).toBe(true);
        expect(m.model.nombre.es).toMatch(/\(sintético\)$/);
        expect(m.model.nombre.en).toMatch(/\(synthetic\)$/);
      }
    }
    expect(modelsFor("bme688").find((m) => m.synthetic && m.model.tipo === "reproduccion")?.calibration?.chip).toBe("chip-sintetico");
  });

  it("has the IM-V2 bench's measured models, each with its metrics and a verdict, from chip-a", () => {
    for (const sensor of ["bmi270", "bme688", "bmm350"]) {
      const measured = modelsFor(sensor).filter((m) => !m.synthetic);
      expect(measured.map((m) => m.model.tipo).sort()).toEqual(["reproduccion", "ruido-deriva"]);
      for (const m of measured) {
        expect(m.model.origen.placa).toBe("im-v2");
        expect(m.model.origen.chip).toBe("chip-a");
        expect(m.verdict).not.toBeNull();
        if (m.model.calibracion !== null) expect(m.calibration?.chip).toBe("chip-a");
      }
    }
  });

  it("lists measured models before synthetic ones, the best verdict first", () => {
    const base = JSON.parse(readFileSync(resolve(components, "bmi270/models/bmi270-ruido-deriva-sintetico/model.json"), "utf8")) as Record<string, unknown>;
    const real = (id: string) => ({ ...base, id, sintetico: undefined, nombre: { es: id, en: id } });
    const metrics = (veredicto: string) => ({ validado_con: ["capturas/quieto/s02"], por_magnitud: {}, veredicto });
    const dir = (id: string) => `../../../../packs/components/bmi270/models/${id}/`;
    const loaded = loadSensorModels({
      models: { [`${dir("a")}model.json`]: real("a"), [`${dir("b")}model.json`]: real("b"), [`${dir("s")}model.json`]: { ...base, id: "s" } },
      metrics: { [`${dir("a")}metricas.json`]: metrics("pobre"), [`${dir("b")}metricas.json`]: metrics("bueno") },
      calibrations: {},
      csvs: {},
      catalog: new Set(["bmi270"]),
    });
    expect(sortModels([...loaded.values()]).map((m) => [m.model.id, m.verdict, m.synthetic])).toEqual([
      ["b", "bueno", false],
      ["a", "pobre", false],
      ["s", null, true],
    ]);
    expect(() =>
      loadSensorModels({ models: { [`${dir("x")}model.json`]: real("y") }, metrics: {}, calibrations: {}, csvs: {}, catalog: new Set(["bmi270"]) }),
    ).toThrow(/is not its folder's name/);
  });
});
