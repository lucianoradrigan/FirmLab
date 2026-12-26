import type { ModulePack } from "@firmlab/pack-schema/module";
import { describe, expect, it } from "vitest";
import en from "@/locales/en/chip.json";
import es from "@/locales/es/chip.json";
import { MODULES } from "@/platform/module-registry";
import { currentIn, currentText, moduleFor, sensorSheets } from "./sensor-sheets";

const all: readonly ModulePack[] = [...MODULES.values()];
const num = (v: number) => String(v);

describe("sensorSheets", () => {
  it("puts the board's own sensors first, matched to the catalogue, and the rest after", () => {
    const { onBoard, catalogue } = sensorSheets(
      [
        { name: "BME688", bus: "i2c", address: "0x76" },
        { name: "AD7794", bus: "spi" },
      ],
      all,
    );
    expect(onBoard.map((s) => [s.name, s.module?.id])).toEqual([["BME688", "bme688"], ["AD7794", undefined]]);
    expect(onBoard[0]?.address).toBe("0x76");
    expect(catalogue.some((s) => s.module?.id === "bme688")).toBe(false);
    expect(catalogue.every((s) => s.module?.kind === "sensor")).toBe(true);
    expect(catalogue.find((s) => s.module?.id === "bme280")?.address).toBe("0x76");
  });

  it("matches by id or by the start of the name, never by a substring", () => {
    expect(moduleFor("bmi270", all)?.id).toBe("bmi270");
    expect(moduleFor("BMA530", all)?.id).toBe("bma530");
    expect(moduleFor("MA530", all)).toBeUndefined();
  });

  it("gives every sensor with a datasheet its supply current, cited", () => {
    const sensors = all.filter((m) => m.kind === "sensor" && m.datasheet);
    expect(sensors.length).toBeGreaterThanOrEqual(7);
    for (const m of sensors) {
      expect(m.power?.length, m.id).toBeGreaterThan(0);
      for (const p of m.power ?? []) expect(p.where, `${m.id} ${p.mode}`).toBeTruthy();
    }
  });

  it("names each mode in English as its pack does, and in Spanish once per mode", () => {
    const modes = (all.filter((m) => m.power).map((m) => [m.id, m.power?.map((p) => p.mode)]));
    expect(Object.entries(en.sensors.modes)).toEqual(expect.arrayContaining(modes));
    expect(Object.keys(en.sensors.modes).length).toBe(modes.length);
    for (const [id, list] of Object.entries(en.sensors.modes))
      expect(es.sensors.modes[id as keyof typeof es.sensors.modes].length, id).toBe(list.length);
  });
});

describe("currents", () => {
  it("reads in the unit that fits", () => {
    expect(currentIn(340)).toEqual({ value: 340, unit: "mA" });
    expect(currentIn(0.685)).toEqual({ value: 685, unit: "µA" });
    expect(currentIn(0.0036)).toEqual({ value: 3.6, unit: "µA" });
    expect(currentIn(0.00015)).toEqual({ value: 0.15, unit: "µA" });
    expect(currentIn(0.0001)).toEqual({ value: 0.1, unit: "µA" });
    expect(currentIn(0.00005)).toEqual({ value: 50, unit: "nA" });
  });

  it("writes a typical value, or the range the datasheet gives", () => {
    expect(currentText({ typ: 0.0018 }, num)).toBe("1.8 µA");
    expect(currentText({ min: 1, max: 1.5 }, num)).toBe("1–1.5 mA");
    expect(currentText({ min: 0.04, max: 0.05 }, num)).toBe("40–50 µA");
    expect(currentText({ max: 0.3 }, num)).toBe("≤ 300 µA");
  });
});
