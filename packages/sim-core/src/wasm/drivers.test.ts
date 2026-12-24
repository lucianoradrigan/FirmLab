import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Bmi270 } from "../sensors/bmi270.ts";
import { i2cModel, type I2cModelName, setI2cValues } from "../sensors/catalog.ts";
import { I2cBus, type I2cTransaction, type RegisterDevice } from "../sensors/i2c.ts";
import { SimClock, timingContext, type TimingMode } from "../sensors/timing.ts";
import { PowerLedger } from "../power.ts";
import { canSuspend, ESP_IDF_I2C_DRIVER_US, runWasm, transact, type WasmEnd } from "./program.ts";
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
  noWait: Record<"bme688" | "bmi270", string>;
}
const manifest = JSON.parse(readFileSync(join(fixtures, "manifest.json"), "utf8")) as Manifest;

function board(values: Partial<Record<I2cModelName, Record<string, number>>> = {}, mode: TimingMode = "ideal") {
  const bus = new I2cBus({ timing: timingContext({ mode, clock: new SimClock() }) });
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
    expect(Object.keys(manifest.drivers).sort()).toEqual(["bme688", "bmi270", "bmm350", "firmlab-i2c", "foc", "fxl6408"]);
    for (const [name, entry] of Object.entries(manifest.drivers)) {
      expect(sha(wasm(name)), name).toBe(entry.wasm);
      for (const [file, sum] of Object.entries(entry.sources)) expect(sha(readFileSync(join(root, file))), file).toBe(sum);
    }
    expect(sha(wasm("bme688-wrong-register"))).toBe(manifest.wrongRegister);
    expect(sha(wasm("bme688-no-wait"))).toBe(manifest.noWait.bme688);
    expect(sha(wasm("bmi270-no-wait"))).toBe(manifest.noWait.bmi270);
  });
});

describe("ESP32 drivers in WebAssembly against the register models (Etapa 17.5)", () => {
  it("firmlab-i2c's scan finds the five chips of the sensor board, as on the IM-V2", async () => {
    const { out, end } = await run("firmlab-i2c", board().bus, 1000);
    expect(end).toEqual({ kind: "exit", code: 0 });
    expect(out.match(/^I2C 0x[0-9A-F]{2}$/gm)).toEqual(["I2C 0x14", "I2C 0x18", "I2C 0x44", "I2C 0x68", "I2C 0x76"]);
    expect(out).toMatch(/^I \(0\) firmlab_i2c: 5 dispositivo\(s\) en el bus$/m);
  });

  it("the BMA530 answers its ID, 0xC2 (Etapa 21.5)", () => {
    const { bus } = board();
    expect(transact(bus, 0x18, new Uint8Array([0x00]), 1)).toEqual(new Uint8Array([0xc2]));
    expect(transact(bus, 0x19, new Uint8Array([0x00]), 1)).toBeNull();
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

// Etapa 18.4–18.5: the golden tests of time. The drivers as they are wait (for new_data, for the
// reset, for init_ok) and work in "real" mode, with the times measured on the IM-V2; the same
// drivers without their waits (build-drivers.sh) fail as they did on the board; in "ideal" mode,
// where everything happens at once, both work: the difference the timing switch shows a student.
const T_LINE = /^T=(-?\d+)\.(\d\d) C {2}P=(\d+) Pa {2}H=(\d+)\.(\d{3}) % {2}gas=(\d+) ohm$/;
const temps = (out: string) =>
  out
    .split("\n")
    .map((l) => T_LINE.exec(l))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(`${m[1]}.${m[2]}`));

describe("the golden tests of time (Etapa 18.4, WebAssembly engine)", () => {
  const air = { celsius: 31.5, hpa: 987.6, rh: 62, gas_ohm: 80000 };

  it("BME688 with its wait, real mode: each reading right, the polls of new_data in the log", async () => {
    const { bus } = board({ bme688: air }, "real");
    const log: I2cTransaction[] = [];
    bus.onTransaction((t) => log.push(t));
    const { out } = await run("bme688", bus, 3500);
    const t = temps(out);
    expect(t.length, out).toBeGreaterThanOrEqual(3);
    for (const c of t) expect(c).toBeCloseTo(31.5, 1);
    // Etapa 21.5: delay_ms(10) waits at least 10 ms, two ticks (vTaskDelay(2) ends on the second
    // tick change: 10–20 ms), so after the first wait the polls are 20 ms apart. The 118.9 ms
    // measurement shows 0x1D read as not ready (bit 7 clear) five or six times, then ready.
    const status = log.filter((x) => x.op === "read" && x.reg === 0x1d).map((x) => x.bytes[0] ?? 0);
    const firstReady = status.findIndex((b) => (b & 0x80) !== 0);
    expect(firstReady).toBeGreaterThanOrEqual(5);
    expect(firstReady).toBeLessThanOrEqual(6);
  });

  it("vTaskDelay(n) ends on the n-th tick change, as FreeRTOS's (Etapa 21.5)", async () => {
    // On the board, vTaskDelay(1) lasted 1.9–8.1 ms with the 10 ms tick: it depends on the phase.
    // The BME688's polls of 0x1D, two ticks each, start at a tick change plus the poll's own bus
    // time; the first wait after the forced-mode write is shorter than 20 ms (the rest of a tick
    // and one more).
    const { bus } = board({ bme688: air }, "real");
    const log: I2cTransaction[] = [];
    bus.onTransaction((t) => log.push(t));
    await run("bme688", bus, 1500);
    const polls = log.filter((x) => x.op === "write" && x.reg === 0x1d).map((x) => x.atUs);
    expect(polls.length).toBeGreaterThan(4);
    for (const at of polls) expect(at % 10_000, `${at}`).toBeLessThan(1_000);
    const forced = log.find((x) => x.op === "write" && x.reg === 0x74 && ((x.bytes[1] ?? 0) & 0x03) === 0x01);
    if (!forced) throw new Error("no forced-mode write");
    const first = polls.find((at) => at > forced.atUs) ?? Number.NaN;
    expect(first - forced.atUs).toBeGreaterThan(10_000);
    expect(first - forced.atUs).toBeLessThanOrEqual(20_000);
  });

  it("each transaction costs ESP-IDF's driver time too: the BMI270's upload as on the board (Etapa 21.5)", async () => {
    // On the IM-V2 the configuration upload (INIT_CTRL 0 → 1) took 228.9 ms; the wire alone gave
    // 201.3 ms. With the driver's cost per transaction it is within ±10 % ("bueno", D2's timing rule).
    const { bus } = board({ bmi270: {} }, "real");
    const log: I2cTransaction[] = [];
    bus.onTransaction((t) => log.push(t));
    await run("bmi270", bus, 1500);
    const ctrl = log.filter((x) => x.op === "write" && x.reg === 0x59);
    const start = ctrl.find((x) => x.bytes[1] === 0x00)?.atUs ?? Number.NaN;
    const end = ctrl.find((x) => x.bytes[1] === 0x01)?.atUs ?? Number.NaN;
    const ms = (end - start) / 1000;
    expect(ms).toBeGreaterThan(228.9 * 0.9);
    expect(ms).toBeLessThan(228.9 * 1.1);
    expect(ESP_IDF_I2C_DRIVER_US).toBe(108);
  });

  it("BME688 without its wait, real mode: the first reading comes from empty registers, as on the board", async () => {
    const { out } = await run("bme688-no-wait", board({ bme688: air }, "real").bus, 3500);
    const t = temps(out);
    expect(t.length, out).toBeGreaterThanOrEqual(2);
    expect(Math.abs((t[0] ?? 31.5) - 31.5)).toBeGreaterThan(5);
  });

  it("BME688 without its wait reads the previous measurement: a change shows one reading late", async () => {
    const { bus, devices } = board({ bme688: { celsius: 20 } }, "real");
    const bme = devices.get("bme688");
    let out = "";
    let lines = 0;
    await runWasm(wasm("bme688-no-wait"), bus, {
      output: (text) => {
        out += text;
        const n = temps(out).length;
        if (n !== lines && n === 2 && bme) setI2cValues(bme, { celsius: 30 });
        lines = n;
      },
    }, { limitMs: 5500, suspend: false });
    const t = temps(out);
    // Reading 3 was measured before the change took (it was asked for after reading 2, but the
    // values the driver gets are those of the measurement started one second earlier).
    expect(t[1]).toBeCloseTo(20, 0);
    expect(t[2]).toBeCloseTo(20, 0);
    expect(t[3]).toBeCloseTo(30, 0);
  });

  it("BMI270 with its waits, real mode: init_ok and the motion", async () => {
    const { bus } = board({ bmi270: { ax: 0, ay: 0.5, az: -1, gx: 0, gy: 0, gz: 90 } }, "real");
    const { out } = await run("bmi270", bus, 1000);
    expect(out.split("\n")[0]).toBe("BMI270 status 1");
    const m = /^acc (-?\d+) (-?\d+) (-?\d+) mg {2}gyr (-?\d+) (-?\d+) (-?\d+) mdps$/m.exec(out);
    expect(m, out).not.toBeNull();
    expect(Math.abs(Number(m?.[2] ?? 0) - 500)).toBeLessThanOrEqual(2);
  });

  it("BMI270 without its waits, real mode: the write during the reset gets no ACK and init fails, as on the board", async () => {
    const { bus } = board({ bmi270: { az: -1 } }, "real");
    const log: I2cTransaction[] = [];
    bus.onTransaction((t) => log.push(t));
    const { out } = await run("bmi270-no-wait", bus, 1000);
    expect(out).toMatch(/^BMI270: error -?\d+$/m);
    expect(out).not.toMatch(/^acc /m);
    expect(log.some((t) => t.address === 0x68 && !t.ack)).toBe(true);
  });

  it("in ideal mode both versions of both drivers work", async () => {
    for (const name of ["bme688", "bme688-no-wait"]) {
      const t = temps((await run(name, board({ bme688: air }).bus, 2500)).out);
      expect(t[0], name).toBeCloseTo(31.5, 1);
    }
    for (const name of ["bmi270", "bmi270-no-wait"]) {
      const { out } = await run(name, board({ bmi270: { az: -1 } }).bus, 500);
      expect(out.split("\n")[0], name).toBe("BMI270 status 1");
    }
  });

  it("BMM350 with its waits, real mode: OTP, field and heading as in ideal mode", async () => {
    const { out } = await run("bmm350", board({ bmm350: { mx: 20, my: 20, mz: -40 } }, "real").bus, 1500);
    const m = /^B = (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) uT {2}rumbo (-?\d+) grados$/m.exec(out);
    expect(m, out).not.toBeNull();
    expect(Number(m?.[4])).toBe(45);
  });

  it("the simulated clock moves with each transaction in real mode: esp_timer_get_time sees it", async () => {
    const real = board({}, "real").bus;
    const ideal = board({}).bus;
    await run("firmlab-i2c", real, 1000);
    await run("firmlab-i2c", ideal, 1000);
    // The scan addresses 112 devices: in real mode each costs bus time.
    expect(real.timing.clock.now()).toBeGreaterThan(ideal.timing.clock.now());
  });
});

describe("the power meter on the ESP32 labs (Etapa 18.9)", () => {
  it("bme688: the CPU waits in vTaskDelay, the chip measures then heats once a second", async () => {
    const { bus } = board({}, "real");
    const power = new PowerLedger(() => bus.timing.clock.now());
    bus.meter(power);
    const end = await runWasm(wasm("bme688"), bus, { output: () => {} }, { limitMs: 10_500, suspend: false, power });
    expect(end).toEqual({ kind: "time-limit" });
    const snap = power.snapshot();
    const part = (key: string) => snap.parts.find((p) => p.key === key)?.states ?? {};
    const cpu = part("cpu");
    // Ten one-second delays; the rest is the driver polling and the bus.
    expect(cpu["delay"]?.ms).toBeGreaterThanOrEqual(10_000);
    expect(cpu["busy"]?.ms).toBeGreaterThan(0);
    expect((cpu["delay"]?.ms ?? 0) + (cpu["busy"]?.ms ?? 0)).toBeCloseTo(snap.at, 1);
    // One forced measurement per reading: T, P and H (16.1 ms on the bench), then the heater's 100 ms.
    const bme = part("i2c:0x76");
    expect(bme["measuring"]?.entries).toBeGreaterThanOrEqual(10);
    expect((bme["measuring"]?.ms ?? 0) / (bme["measuring"]?.entries ?? 1)).toBeCloseTo(16.1, 0);
    expect((bme["heating"]?.ms ?? 0) / (bme["heating"]?.entries ?? 1)).toBeGreaterThan(100);
    // The other chips on the board: never switched on by this lab.
    expect(Object.keys(part("i2c:0x68"))).toEqual(["suspend"]);
    expect(Object.keys(part("i2c:0x14"))).toEqual(["suspend"]);
  });

  it("bmi270: both sensors on after the configuration upload", async () => {
    const { bus } = board({}, "real");
    const power = new PowerLedger(() => bus.timing.clock.now());
    bus.meter(power);
    await runWasm(wasm("bmi270"), bus, { output: () => {} }, { limitMs: 3000, suspend: false, power });
    const imu = power.snapshot().parts.find((p) => p.key === "i2c:0x68")?.states ?? {};
    expect(imu["suspend"]?.ms).toBeGreaterThan(0);
    const on = Object.keys(imu).filter((s) => s !== "suspend");
    expect(on.length).toBeGreaterThan(0);
    expect(on.reduce((sum, s) => sum + (imu[s]?.ms ?? 0), 0)).toBeGreaterThan(2000);
  });
});
