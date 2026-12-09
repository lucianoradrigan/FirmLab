import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Bme688 } from "../sensors/bme688.ts";
import { Bmi270 } from "../sensors/bmi270.ts";
import { Bmm350 } from "../sensors/bmm350.ts";
import { Fxl6408 } from "../sensors/fxl6408.ts";
import { parseIntelHex } from "./hex.ts";
import { AvrMachine, CLOCK_HZ } from "./machine.ts";

// Etapa 16.3, the gold test: the block library's C drivers (packs/blocks/bme688, bmi270, bmm350,
// fxl6408), unmodified, compiled for the ATmega328P (fixtures/uno/GOLD-BLOCKS.hex, `make
// uno-gold`) and run in avr8js against the sim-core models. Two independent readings of the
// same datasheets meet here: if the driver or the model drifts from the chip, this fails.

const MS = CLOCK_HZ / 1000;

function boot() {
  const serial: number[] = [];
  const hex = readFileSync(new URL("../../fixtures/uno/GOLD-BLOCKS.hex", import.meta.url), "utf8");
  const machine = new AvrMachine(parseIntelHex(hex), { serial: (b) => serial.push(b), pin: () => {} });
  const env = new Bme688(0x77);
  const imu = new Bmi270(0x68);
  const mag = new Bmm350(0x14);
  const io = new Fxl6408(0x44);
  for (const d of [env, imu, mag, io]) machine.attachI2c(d);
  // Complete lines only: the last one may still be printing when the run stops.
  const lines = () => String.fromCharCode(...serial).split("\r\n").slice(0, -1);
  const last = (prefix: string) => [...lines()].reverse().find((l) => l.startsWith(`${prefix} `) && !l.includes("init") && !l.includes("status"));
  return { machine, env, imu, mag, io, lines, last, run: (ms: number) => machine.run(ms * MS) };
}

describe("Etapa 16.3: the blocks' drivers against the sensor models (gold test, avr8js)", () => {
  it("every driver initialises, and the BMI270 accepts its configuration file", { timeout: 120_000 }, () => {
    const { imu, lines, run } = boot();
    run(1800);
    expect(lines()).toEqual(expect.arrayContaining(["bme688 init 0", "bmi270 init 0", "bmi270 status 1", "bmm350 init 0", "fxl6408 init 0"]));
    expect(imu.problem).toBeNull();
    expect(imu.initialised).toBe(true);
  });

  it("each reads back what the student set, in its own units", { timeout: 120_000 }, () => {
    const { env, imu, mag, io, last, run } = boot();
    env.setEnvironment({ celsius: 21.5, hpa: 1002.3, rh: 37.25, gasOhm: 81000 });
    imu.setMotion({ ax: 0.5, ay: 0, az: 1, gx: 0, gy: -125, gz: 250 });
    mag.setField({ mx: 30, my: -10, mz: 45, celsius: 26 });
    run(2200);

    const [t, p, h, gas, valid] = (last("bme688") ?? "").split(" ").slice(1).map(Number);
    expect(t).toBe(2150); // 0.01 °C
    expect(Math.abs((p ?? 0) - 100230)).toBeLessThanOrEqual(2); // Pa
    expect(Math.abs((h ?? 0) - 37250)).toBeLessThanOrEqual(30); // 0.001 %RH
    expect(Math.abs((gas ?? 0) - 81000) / 81000).toBeLessThan(0.02);
    expect(valid).toBe(1);
    expect(env.measurements).toBeGreaterThan(1);

    // ±2 g and ±2000 °/s: whole counts, so the driver's mg and mdps are exact.
    expect((last("bmi270") ?? "").split(" ").slice(1).map(Number)).toEqual([500, 0, 1000, 0, -125000, 250000]);

    const [mx, my, mz, mt] = (last("bmm350") ?? "").split(" ").slice(1).map(Number);
    expect(mx).toBeCloseTo(30, 1);
    expect(my).toBeCloseTo(-10, 1);
    expect(mz).toBeCloseTo(45, 1);
    expect(mt).toBeCloseTo(26, 1);

    // The SD's chip select behind the expander: IO0 an output, then low and high every loop.
    expect(io.history[0]).toEqual([1, 1]);
    expect(io.history.slice(1, 3)).toEqual([[1, 0], [1, 1]]);
  });
});
