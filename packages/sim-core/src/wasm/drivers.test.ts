import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Bmi270 } from "../sensors/bmi270.ts";
import { i2cModel, type I2cModelName, setI2cValues } from "../sensors/catalog.ts";
import { I2cBus, type RegisterDevice } from "../sensors/i2c.ts";
import { canSuspend, runWasm, type WasmEnd } from "./program.ts";
import { WASM_SENSOR_BOARD } from "./worker.ts";

// Etapa 17.5: the ESP32 sensor blocks, compiled to WebAssembly with wasi-sdk (tools/wasm), run
// against sim-core's register models: the real drivers, the blocks' own examples.

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../../..");
const fixtures = join(here, "../../fixtures/wasm");
const wasm = (name: string) => readFileSync(join(fixtures, `${name}.wasm`));
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

interface Manifest {
  wasiSdk: string;
  drivers: Record<string, { wasm: string; sources: Record<string, string> }>;
  wrongRegister: string;
}
const manifest = JSON.parse(readFileSync(join(fixtures, "manifest.json"), "utf8")) as Manifest;

function board(values: Partial<Record<I2cModelName, Record<string, number>>> = {}) {
  const bus = new I2cBus();
  const devices = new Map<I2cModelName, RegisterDevice>();
  for (const s of WASM_SENSOR_BOARD) {
    const device = i2cModel(s.model, s.address);
    if (!device) throw new Error(s.model);
    const v = values[s.model];
    if (v) setI2cValues(device, v);
    bus.attach(device);
    devices.set(s.model, device);
  }
  return { bus, devices };
}

async function run(name: string, bus: I2cBus, limitMs: number, suspend = false): Promise<{ out: string; end: WasmEnd }> {
  let out = "";
  const end = await runWasm(wasm(name), bus, { output: (t) => (out += t) }, { limitMs, suspend });
  return { out, end };
}

describe("the prebuilt drivers (tools/wasm/build-drivers.sh)", () => {
  it("match their sources: rebuild them with `make wasm-drivers` after changing a block", () => {
    expect(manifest.wasiSdk).toBe("34.0");
    expect(Object.keys(manifest.drivers).sort()).toEqual(["bme688", "bmi270", "bmm350", "firmlab-i2c", "fxl6408"]);
    for (const [name, entry] of Object.entries(manifest.drivers)) {
      expect(sha(wasm(name)), name).toBe(entry.wasm);
      for (const [file, sum] of Object.entries(entry.sources)) expect(sha(readFileSync(join(root, file))), file).toBe(sum);
    }
    expect(sha(wasm("bme688-wrong-register"))).toBe(manifest.wrongRegister);
  });
});

describe("ESP32 drivers in WebAssembly against the register models (Etapa 17.5)", () => {
  it("firmlab-i2c's scan finds the four chips of the sensor board", async () => {
    const { out, end } = await run("firmlab-i2c", board().bus, 1000);
    expect(end).toEqual({ kind: "exit", code: 0 });
    expect(out.match(/^I2C 0x[0-9A-F]{2}$/gm)).toEqual(["I2C 0x14", "I2C 0x44", "I2C 0x68", "I2C 0x76"]);
    expect(out).toMatch(/^I \(0\) firmlab_i2c: 4 dispositivo\(s\) en el bus$/m);
  });

  it("the BME688 driver reads the values set from the page", async () => {
    const { out, end } = await run("bme688", board({ bme688: { celsius: 31.5, hpa: 987.6, rh: 62, gas_ohm: 80000 } }).bus, 3500);
    expect(end.kind).toBe("time-limit");
    const line = out.split("\n").find((l) => l.startsWith("T="));
    const m = /^T=(-?\d+)\.(\d\d) C {2}P=(\d+) Pa {2}H=(\d+)\.(\d{3}) % {2}gas=(\d+) ohm$/.exec(line ?? "");
    expect(m, out).not.toBeNull();
    if (!m) return;
    expect(Number(`${m[1]}.${m[2]}`)).toBeCloseTo(31.5, 1);
    expect(Number(m[3]) / 100).toBeCloseTo(987.6, 0);
    expect(Number(`${m[4]}.${m[5]}`)).toBeCloseTo(62, 0);
    expect(Math.abs(Number(m[6]) - 80000) / 80000).toBeLessThan(0.05);
  });

  it("the BMI270 uploads its configuration file, INTERNAL_STATUS reads init_ok, then the motion set", async () => {
    const { bus, devices } = board({ bmi270: { ax: 0, ay: 0.5, az: -1, gx: 0, gy: 0, gz: 90 } });
    const { out } = await run("bmi270", bus, 1000);
    expect(out.split("\n")[0]).toBe("BMI270 status 1");
    const imu = devices.get("bmi270");
    expect(imu).toBeInstanceOf(Bmi270);
    expect(imu?.peek(Bmi270.INTERNAL_STATUS)).toBe(0x01);
    const m = /^acc (-?\d+) (-?\d+) (-?\d+) mg {2}gyr (-?\d+) (-?\d+) (-?\d+) mdps$/m.exec(out);
    expect(m, out).not.toBeNull();
    const [, ax, ay, az, , , gz] = (m ?? []).map(Number);
    expect(Math.abs((ax ?? 99) - 0)).toBeLessThanOrEqual(2);
    expect(Math.abs((ay ?? 0) - 500)).toBeLessThanOrEqual(2);
    expect(Math.abs((az ?? 0) + 1000)).toBeLessThanOrEqual(2);
    expect(Math.abs((gz ?? 0) - 90000)).toBeLessThanOrEqual(50);
  });

  it("the BMM350 driver applies its OTP and reads the field set, and the heading", async () => {
    const { out } = await run("bmm350", board({ bmm350: { mx: 20, my: 20, mz: -40 } }).bus, 1000);
    const m = /^B = (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) uT {2}rumbo (-?\d+) grados$/m.exec(out);
    expect(m, out).not.toBeNull();
    const [, x, y, z, heading] = (m ?? []).map(Number);
    expect(x).toBeCloseTo(20, 0);
    expect(y).toBeCloseTo(20, 0);
    expect(z).toBeCloseTo(-40, 0);
    expect(heading).toBe(45);
  });

  it("the FXL6408 driver drives IO0 and reads the IO7 set from the page", async () => {
    const { out } = await run("fxl6408", board({ fxl6408: { in7: 0 } }).bus, 1200);
    expect(out.split("\n").filter(Boolean).slice(0, 3)).toEqual(["IO0=0 IO7=0", "IO0=1 IO7=0", "IO0=0 IO7=0"]);
  });

  it("a driver with a wrong register answers, but with wrong numbers that the lab's check rejects", async () => {
    const { out } = await run("bme688-wrong-register", board({ bme688: { celsius: 31.5, hpa: 987.6, rh: 62 } }).bus, 3500);
    const line = out.split("\n").find((l) => l.startsWith("T=")) ?? "";
    expect(line).not.toBe("");
    expect(line).not.toMatch(/^T=31\.[3-7]\d C/);
  });

  it.runIf(canSuspend())("with JSPI each delay suspends: the page changes a value mid-run, and Stop ends it", async () => {
    const { bus, devices } = board({ bme688: { celsius: 20 } });
    const bme = devices.get("bme688");
    let out = "";
    let delays = 0;
    let stop = false;
    const end = await runWasm(wasm("bme688"), bus, {
      output: (t) => (out += t),
      wait: async () => {
        delays++;
        await Promise.resolve();
        if (bme && out.includes("T=20.")) setI2cValues(bme, { celsius: 30 });
        if (out.includes("T=30.")) stop = true;
      },
      stopping: () => stop,
    });
    expect(end).toEqual({ kind: "stopped" });
    expect(delays).toBeGreaterThan(1);
    expect(out).toMatch(/T=20\.\d\d C[\s\S]*T=30\.\d\d C/);
  });
});
