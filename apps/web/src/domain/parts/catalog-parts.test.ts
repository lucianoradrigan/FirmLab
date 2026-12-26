import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEVICE_MODELS } from "@firmlab/sim-core/parts";
import { describe, expect, it } from "vitest";
import { DRIVERS, MOTOR_PIN } from "@/domain/bench/pins";
import catalogPins from "../../../../../packs/firmware/parts/pins.json";
import { getBoard } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import { deviceOf, startingKnobs } from "./live";
import { PART_PINS } from "./pins";

// Línea P, P2: what the parts' sheets promise against the code that keeps it: the device that runs
// each one, the examples on the pins the page shows, and the drivers' own motor leg.

const ROOT = resolve(import.meta.dirname, "../../../../..");
const FRAMEWORK: Readonly<Record<string, string>> = { "arduino-uno-r3": "arduino-avr/main.cpp", "esp32-s3-devkitc1": "esp32-arduino/main.cpp", "nucleo-g474re": "stm32-arduino/main.cpp", "raspberry-pi-5": "rpi-python/main.py" };
const table = catalogPins as Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>>;
const modules = readdirSync(resolve(ROOT, "packs/components")).flatMap((id) => catalog.module(id) ?? []);

describe("the catalogue's parts (Línea P)", () => {
  it("every simulated part names a device there is, with controls that start inside their range", () => {
    const run = modules.filter((m) => m.simulation.run);
    expect(run.length).toBeGreaterThan(8);
    for (const m of run) {
      expect(DEVICE_MODELS, m.id).toContain(m.simulation.run?.device);
      for (const signal of Object.values(m.simulation.run?.pins ?? {})) expect(m.signals.map((s) => s.name), m.id).toContain(signal);
      const dev = deviceOf({ id: "x", module: m, pins: PART_PINS["arduino-uno-r3"]?.[m.id] ?? {} });
      expect(dev?.options, m.id).toMatchObject(startingKnobs(m.simulation.run!));
      expect(m.simulation.engines, m.id).toContain("avr8js");
      expect(existsSync(resolve(ROOT, `packages/sim-core/fixtures/parts/${m.id}.hex`)), `${m.id}: no .hex to try`).toBe(true);
    }
  });

  it("each example is there, on the pins its page shows", () => {
    for (const [board, parts] of Object.entries(table)) {
      for (const [id, pins] of Object.entries(parts)) {
        const module = catalog.module(id);
        expect(module, id).toBeDefined();
        expect(Object.keys(pins).sort(), `${id} on ${board}`).toEqual(module!.signals.map((s) => s.name).sort());
        const known = new Set(getBoard(board)?.headers.flatMap((h) => h.pins) ?? []);
        for (const pin of Object.values(pins)) expect(known.has(pin) || /^CH\d$/.test(pin), `${id} on ${board}: ${pin}`).toBe(true);
        expect(new Set(Object.values(pins)).size, `${id} on ${board}: a pin twice`).toBe(Object.keys(pins).length);
        const file = resolve(ROOT, "packs/firmware/parts", id, FRAMEWORK[board]!);
        if (existsSync(file)) expect(readFileSync(file, "utf8").length).toBeGreaterThan(200);
      }
    }
  });

  it("a driver's own motor leg is the one its sheet says", () => {
    for (const m of modules) {
      const motor = m.load?.motor;
      if (motor) expect(MOTOR_PIN[m.id], m.id).toBe(motor.pin);
      expect(DRIVERS[m.id], m.id).toEqual(motor?.logic ? { pin: motor.pin, logic: motor.logic === "board" } : undefined);
    }
  });

  it("a part without a data sheet says why, and so does a generic one", () => {
    for (const m of modules) if (m.datasheet === null) expect(m.genericWhy, m.id).toBeDefined();
  });
});
