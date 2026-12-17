import { describe, expect, it } from "vitest";
import { chipFor } from "@/platform/chip-registry";
import { MODULES } from "@/platform/module-registry";
import { CPU_STATES, DELAY_MODES, meter, SENSOR_STATES } from "./power-meter";

const sensorModes = (model: string) => MODULES.get(model)?.power;

describe("the emulator's power meter", () => {
  it("maps every state to a mode the packs publish", () => {
    const engines = { avr8js: "atmega328p", wasm: "esp32s3" } as const;
    for (const [engine, mcu] of Object.entries(engines)) {
      const ids = chipFor(mcu).power.map((m) => m.id);
      for (const id of Object.values(CPU_STATES[engine] ?? {})) if (id && id !== "delay") expect(ids, `${engine} ${id}`).toContain(id);
      if (engine === "wasm") for (const d of DELAY_MODES) expect(ids).toContain(d);
    }
    for (const [model, states] of Object.entries(SENSOR_STATES)) {
      const modes = (sensorModes(model) ?? []).map((m) => m.mode);
      for (const s of Object.values(states)) if (s) expect(modes, `${model} ${s.mode}`).toContain(s.mode);
    }
  });

  it("averages the CPU and a sensor over the run (the SEN-02 BME688 lab, 10 s)", () => {
    const m = meter({
      snapshot: {
        at: 10_000,
        parts: [
          { key: "i2c:0x76", model: "bme688", states: { sleep: { ms: 8_900, entries: 10 }, measuring: { ms: 100, entries: 10 }, heating: { ms: 1000, entries: 10 } } },
          { key: "cpu", model: "wasm", states: { busy: { ms: 100, entries: 10 }, delay: { ms: 9_900, entries: 10 } } },
        ],
      },
      chipModes: chipFor("esp32s3").power,
      sensorModes,
      delay: "light-sleep",
    });
    const [cpu, bme] = m.parts;
    expect(cpu?.cpu).toBe(true);
    // 66.2 mA for 0.1 s and 0.24 mA for 9.9 s.
    expect(cpu?.averageMa).toBeCloseTo((66.2 * 0.1 + 0.24 * 9.9) / 10, 6);
    // The heater 12 mA for 1 s, ten measurements at 0.0037 mA·s each, asleep 0.00015 mA the rest.
    expect(bme?.averageMa).toBeCloseTo((12 * 1 + 10 * 0.0037 + 0.00015 * 8.9) / 10, 6);
    expect(m.averageMa).toBeCloseTo((cpu?.averageMa ?? 0) + (bme?.averageMa ?? 0), 9);
    expect(m.partial).toBe(false);
    expect(bme?.rows[0]?.state).toBe("sleep");
  });

  it("counts a state without a figure as time, and says the average is a floor", () => {
    const m = meter({
      snapshot: { at: 1000, parts: [{ key: "cpu", model: "avr8js", states: { active: { ms: 500, entries: 1 }, standby: { ms: 500, entries: 1 } } }] },
      chipModes: chipFor("atmega328p").power,
      sensorModes,
      delay: "modem-sleep",
    });
    expect(m.partial).toBe(true);
    expect(m.parts[0]?.unknownMs).toBe(500);
    expect(m.averageMa).toBeCloseTo(5.2 * 0.5, 9);
    expect(m.parts[0]?.rows.find((r) => r.state === "standby")?.name).toEqual({ kind: "state", state: "standby" });
  });

  it("leans high when the MPU-6050 is awake (its figure includes the DMP)", () => {
    const m = meter({
      snapshot: { at: 1000, parts: [{ key: "i2c:0x68", model: "mpu6050", states: { "acc-gyr": { ms: 1000, entries: 1 } } }] },
      chipModes: [],
      sensorModes,
      delay: "modem-sleep",
    });
    expect(m.leansHigh).toBe(true);
    expect(m.averageMa).toBeCloseTo(3.9, 9);
  });
});
