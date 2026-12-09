import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Bme688, bme688Gas } from "./bme688.ts";
import { BMI270_CONFIG_FNV1A, Bmi270 } from "./bmi270.ts";
import { Bmm350 } from "./bmm350.ts";
import { i2cModel, setI2cValues } from "./catalog.ts";
import { Fxl6408 } from "./fxl6408.ts";
import { I2cBus } from "./i2c.ts";

// Etapa 16.3: the models of the block library's sensors, driven the way their drivers drive them.

function write(bus: I2cBus, address: number, reg: number, ...bytes: number[]): void {
  bus.connect(address, true);
  bus.write(reg);
  for (const b of bytes) bus.write(b);
  bus.stop();
}

function read(bus: I2cBus, address: number, reg: number, n: number): number[] {
  bus.connect(address, true);
  bus.write(reg);
  bus.connect(address, false);
  const out = Array.from({ length: n }, () => bus.read());
  bus.stop();
  return out;
}

/** The Bosch file, from the block (the C header is the one source). */
function bmi270File(): number[] {
  const header = readFileSync(new URL("../../../../packs/blocks/bmi270/include/bmi270_config_file.h", import.meta.url), "utf8");
  const body = header.slice(header.indexOf("bmi270_config_file["));
  return [...body.slice(body.indexOf("{") + 1, body.indexOf("};")).matchAll(/0x([0-9a-fA-F]{2})/g)].map((m) => parseInt(m[1] ?? "0", 16));
}

function uploadBmi270(bus: I2cBus, file: number[], { powerSave = false, chunk = 32 } = {}): void {
  write(bus, 0x68, 0x7c, powerSave ? 0x01 : 0x00);
  write(bus, 0x68, 0x59, 0x00);
  for (let i = 0; i < file.length; i += chunk) {
    write(bus, 0x68, 0x5b, (i / 2) & 0x0f, (i / 2) >> 4);
    write(bus, 0x68, 0x5e, ...file.slice(i, i + chunk));
  }
  write(bus, 0x68, 0x59, 0x01);
}

describe("Etapa 16.3: the block library's sensor models", () => {
  it("BMI270: the bundled file hashes to the constant the model checks", () => {
    const file = bmi270File();
    expect(file.length).toBe(8192);
    let hash = 0x811c9dc5;
    for (const b of file) hash = Math.imul(hash ^ b, 0x01000193) >>> 0;
    expect(hash).toBe(BMI270_CONFIG_FNV1A);
  });

  it("BMI270: init_ok only after the right file, whole, with power save off; then data by range", () => {
    const file = bmi270File();
    const bus = new I2cBus();
    const imu = new Bmi270();
    bus.attach(imu);
    expect(read(bus, 0x68, 0x00, 1)).toEqual([0x24]);
    expect(read(bus, 0x68, 0x21, 1)).toEqual([0x00]);

    uploadBmi270(bus, file, { powerSave: true });
    expect(read(bus, 0x68, 0x21, 1)).toEqual([0x02]);
    expect(imu.problem).toBe("power-save-on");

    write(bus, 0x68, 0x7e, 0xb6); // soft reset
    uploadBmi270(bus, file.slice(0, 4096));
    expect(imu.problem).toBe("incomplete");

    write(bus, 0x68, 0x7e, 0xb6);
    uploadBmi270(bus, file.map((b, i) => (i === 100 ? b ^ 1 : b)));
    expect(imu.problem).toBe("wrong-file");

    write(bus, 0x68, 0x7e, 0xb6);
    uploadBmi270(bus, file, { chunk: 30 });
    expect(read(bus, 0x68, 0x21, 1)).toEqual([0x01]);
    imu.setMotion({ ax: 0.5, az: -1, gz: 250 });
    expect(read(bus, 0x68, 0x03, 1)).toEqual([0x00]); // nothing enabled yet
    write(bus, 0x68, 0x7d, 0x0e);
    write(bus, 0x68, 0x41, 0x00); // ±2 g: 16384 LSB/g
    write(bus, 0x68, 0x43, 0x00); // ±2000 dps: 16.384 LSB/dps
    expect(read(bus, 0x68, 0x03, 1)).toEqual([0xc0]);
    const d = read(bus, 0x68, 0x0c, 12);
    const le = (i: number) => (((d[i + 1] ?? 0) << 8) | (d[i] ?? 0)) << 16 >> 16;
    expect([le(0), le(2), le(4), le(10)]).toEqual([8192, 0, -16384, 4096]);
  });

  it("BMM350: two dummy bytes before every read, the zero OTP, then µT and °C", () => {
    const bus = new I2cBus();
    const mag = new Bmm350();
    bus.attach(mag);
    expect(read(bus, 0x14, 0x00, 3)).toEqual([0, 0, 0x33]);
    write(bus, 0x14, 0x50, 0x20 | 5);
    expect(read(bus, 0x14, 0x52, 6).slice(2)).toEqual([0, 0, 0, 1]); // OTP word 5 = 0, cmd_done
    mag.setField({ mx: 30, my: -10, mz: 45, celsius: 25 });
    expect(read(bus, 0x14, 0x30, 3)[2]).toBe(0); // suspended: no data ready
    write(bus, 0x14, 0x06, 0x01);
    const d = read(bus, 0x14, 0x30, 15).slice(2);
    expect(d[0]).toBe(0x04);
    const s24 = (i: number) => ((((d[i + 2] ?? 0) << 16) | ((d[i + 1] ?? 0) << 8) | (d[i] ?? 0)) << 8) >> 8;
    const xy = 1000000 / 1048576 / (14.55 * 19.46 * (1 / 1.5) * 0.714607238769531);
    expect(s24(1) * xy).toBeCloseTo(30, 1);
    expect(s24(4) * xy * 1.01).toBeCloseTo(-10, 1);
  });

  it("FXL6408: reset defaults, outputs drive the pins and the history records a chip select", () => {
    const bus = new I2cBus();
    const io = new Fxl6408();
    bus.attach(io);
    expect(read(bus, 0x44, 0x01, 1)).toEqual([0xa2]);
    expect(read(bus, 0x44, 0x0f, 1)).toEqual([0x00]); // pull-downs
    write(bus, 0x44, 0x05, 0x01); // IO0 high…
    write(bus, 0x44, 0x07, 0xfe); // …not high-Z…
    write(bus, 0x44, 0x03, 0x01); // …and an output
    expect(io.driven()).toBe(0x01);
    write(bus, 0x44, 0x05, 0x00);
    expect(io.history).toEqual([[1, 1], [1, 0]]);
    io.setInput(7, 1);
    expect(read(bus, 0x44, 0x0f, 1)).toEqual([0x80]);
    write(bus, 0x44, 0x01, 0x01); // SW_RST
    expect(io.driven()).toBe(0);
  });

  it("BME688: forced mode fills field 0 with codes that compensate back to what was set", () => {
    const bus = new I2cBus();
    const bme = new Bme688();
    bus.attach(bme);
    expect(read(bus, 0x77, 0xd0, 1)).toEqual([0x61]);
    bme.setEnvironment({ celsius: 21.5, hpa: 1002.3, rh: 37.25, gasOhm: 81000 });
    write(bus, 0x77, 0x71, 0x20);
    write(bus, 0x77, 0x74, 0x55); // forced
    expect(read(bus, 0x77, 0x1d, 1)).toEqual([0x80]);
    expect(read(bus, 0x77, 0x74, 1)).toEqual([0x54]); // back to sleep
    const d = read(bus, 0x77, 0x2c, 2);
    const ohm = bme688Gas(((d[0] ?? 0) << 2) | ((d[1] ?? 0) >> 6), (d[1] ?? 0) & 0x0f);
    expect(Math.abs(ohm - 81000) / 81000).toBeLessThan(0.02);
    expect((d[1] ?? 0) & 0x30).toBe(0x30);
  });

  it("BME688: the compensation is monotonic over the range the model searches, °C and hPa included", async () => {
    const { BME688_CALIBRATION: k, bme688Pressure, bme688Temperature } = await import("./bme688.ts");
    let prevT = -Infinity;
    for (let a = 250000; a <= 800000; a += 5000) {
      const { centi, tFine } = bme688Temperature(k, a);
      expect(centi).toBeGreaterThanOrEqual(prevT);
      prevT = centi;
      let prevP = Infinity;
      for (let b = 150000; b <= 800000; b += 25000) {
        const pa = bme688Pressure(k, tFine, b);
        expect(pa).toBeLessThanOrEqual(prevP);
        prevP = pa;
      }
    }
    expect(bme688Temperature(k, 250000).centi).toBeLessThan(-4000);
    expect(bme688Temperature(k, 800000).centi).toBeGreaterThan(8500);
  });

  it("the catalogue builds them on their addresses and passes the interface's values", () => {
    expect(i2cModel("bme688", 0x76)).toBeInstanceOf(Bme688);
    expect(i2cModel("bme688", 0x68)).toBeNull();
    expect(i2cModel("bmm350", 0x15)).toBeInstanceOf(Bmm350);
    expect(i2cModel("fxl6408", 0x43)).toBeInstanceOf(Fxl6408);
    const bme = i2cModel("bme688", 0x77) as Bme688;
    setI2cValues(bme, { celsius: 30 });
    expect(bme.environment()).toEqual({ celsius: 30, hpa: 1013.25, rh: 45, gasOhm: 50000 });
    const imu = i2cModel("bmi270", 0x69) as Bmi270;
    setI2cValues(imu, { gx: 90 });
    expect(imu.motion().gyro).toEqual([90, 0, 0]);
  });
});
