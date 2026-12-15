import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Bme688 } from "./bme688.ts";
import { Bmi270 } from "./bmi270.ts";
import { Bmm350 } from "./bmm350.ts";
import { I2cBus, type I2cTransaction } from "./i2c.ts";
import { deviceTimingFromFile, MEASURED_TIMING, SimClock, type TimingFileLike, timingContext, type TimingMode } from "./timing.ts";

// Etapa 18.3–18.4: time in the register models, in "real" mode with the bench's measurements.

const packs = new URL("../../../../packs/components/", import.meta.url);

function rig(mode: TimingMode = "real", hz = 400_000, seed?: number) {
  const clock = new SimClock();
  const bus = new I2cBus({ timing: timingContext({ mode, clock, ...(seed === undefined ? {} : { seed }) }), hz });
  const log: I2cTransaction[] = [];
  bus.onTransaction((t) => log.push(t));
  const writeReg = (addr: number, reg: number, ...data: number[]) => {
    const ack = bus.connect(addr, true);
    if (ack) for (const b of [reg, ...data]) bus.write(b);
    bus.stop();
    return ack;
  };
  const readReg = (addr: number, reg: number, n = 1): number[] | null => {
    if (!bus.connect(addr, true)) {
      bus.stop();
      return null;
    }
    bus.write(reg);
    if (!bus.connect(addr, false)) {
      bus.stop();
      return null;
    }
    const out = Array.from({ length: n }, () => bus.read());
    bus.stop();
    return out;
  };
  const wait = (ms: number) => clock.advance(ms * 1000);
  /** Polls a register until `done` (a driver's loop), returning the simulated ms it took. */
  const poll = (addr: number, reg: number, done: (v: number | null) => boolean, limitMs = 1000) => {
    const t0 = clock.now();
    while (clock.now() - t0 < limitMs * 1000) {
      const v = readReg(addr, reg)?.[0] ?? null;
      if (done(v)) return (clock.now() - t0) / 1000;
      wait(0.02);
    }
    return Number.POSITIVE_INFINITY;
  };
  return { clock, bus, log, writeReg, readReg, wait, poll };
}

describe("the timing core (Etapa 18.3)", () => {
  it("each transaction costs bus time in real mode, and none in ideal mode", () => {
    for (const mode of ["real", "ideal"] as const) {
      const r = rig(mode);
      r.bus.attach(new Bme688(0x76));
      r.writeReg(0x76, 0x74, 0x00); // start + address, 2 bytes, stop: 10 + 18 + 1 bits
      r.readReg(0x76, 0xd0); // start + address, 1 byte, repeated start + address, 1 byte, stop: 10 + 9 + 10 + 9 + 1
      const bits = mode === "real" ? 10 + 18 + 1 + 10 + 9 + 10 + 9 + 1 : 0;
      expect(r.clock.now()).toBeCloseTo((bits * 1e6) / 400_000, 6);
    }
  });

  it("a slower bus takes longer: the same read at 100 kHz costs four times 400 kHz", () => {
    const fast = rig("real", 400_000);
    const slow = rig("real", 100_000);
    for (const r of [fast, slow]) {
      r.bus.attach(new Bme688(0x76));
      r.readReg(0x76, 0x1f, 15);
    }
    expect(slow.clock.now()).toBeCloseTo(fast.clock.now() * 4, 6);
  });

  it("the log keeps each message with its time, register, ACK or NACK and bytes", () => {
    const r = rig();
    r.bus.attach(new Bme688(0x76));
    r.readReg(0x76, 0xd0);
    r.readReg(0x50, 0x00);
    expect(r.log.map((t) => [t.address, t.op, t.reg, t.ack, t.bytes])).toEqual([
      [0x76, "write", 0xd0, true, [0xd0]],
      [0x76, "read", 0xd0, true, [0x61]],
      [0x50, "write", null, false, []],
    ]);
    expect(r.log[1]?.atUs).toBeGreaterThan(r.log[0]?.atUs ?? 0);
  });

  it("the defaults are the bench's files (packs/components/<sensor>/timing/chip-a.json)", () => {
    for (const sensor of ["bme688", "bmi270", "bmm350"] as const) {
      const file = JSON.parse(readFileSync(new URL(`${sensor}/timing/chip-a.json`, packs), "utf8")) as TimingFileLike;
      expect(MEASURED_TIMING[sensor]).toEqual(deviceTimingFromFile(file));
    }
  });

  it("with a seed, a step lasts a time between its p10 and p90; without, its median", () => {
    const plain = timingContext({ mode: "real" });
    expect(plain.duration("bmi270", "reset_a_respuesta")).toBe(1816);
    const seeded = timingContext({ mode: "real", seed: 7 });
    const draws = Array.from({ length: 50 }, () => seeded.duration("bmi270", "reset_a_respuesta") ?? 0);
    expect(Math.min(...draws)).toBeGreaterThanOrEqual(1799);
    expect(Math.max(...draws)).toBeLessThanOrEqual(1828);
    expect(new Set(draws).size).toBeGreaterThan(10);
    // The same seed gives the same times.
    const again = timingContext({ mode: "real", seed: 7 });
    expect(Array.from({ length: 50 }, () => again.duration("bmi270", "reset_a_respuesta"))).toEqual(draws);
    expect(plain.duration("bmi270", "no_such_step")).toBeUndefined();
  });

  it("switching to ideal mode at run time lets what was pending happen at once", () => {
    const r = rig();
    r.bus.attach(new Bme688(0x76));
    r.writeReg(0x76, 0x74, 0x25); // forced measurement
    expect(r.readReg(0x76, 0x1d)?.[0]).toBe(0x20);
    r.bus.setMode("ideal");
    expect(r.readReg(0x76, 0x1d)?.[0]).toBe(0x80);
  });
});

describe("BME688 with its measured times (Etapa 18.4)", () => {
  it("a forced measurement takes 16.1 ms without the heater: measuring, then new_data", () => {
    const r = rig();
    r.bus.attach(new Bme688(0x76));
    r.writeReg(0x76, 0x74, 0x25);
    const ms = r.poll(0x76, 0x1d, (v) => ((v ?? 0) & 0x80) !== 0);
    expect(ms).toBeGreaterThan(16.0);
    expect(ms).toBeLessThan(16.2);
  });

  it("with the heater at 100 ms it takes 118.9 ms, and the first gas after a reset is not stable", () => {
    const r = rig();
    const chip = new Bme688(0x76);
    r.bus.attach(chip);
    r.writeReg(0x76, 0x64, 0x59); // gas_wait_0 = 25 × 4 = 100 ms
    r.writeReg(0x76, 0x71, 0x20); // run_gas, profile 0
    expect((chip.measurementUs() ?? 0) / 1000).toBeCloseTo(118.86, 2);
    const stable: number[] = [];
    for (let i = 0; i < 3; i++) {
      r.writeReg(0x76, 0x74, 0x25);
      const ms = r.poll(0x76, 0x1d, (v) => ((v ?? 0) & 0x80) !== 0);
      expect(ms).toBeGreaterThan(118.8);
      expect(ms).toBeLessThan(119.0);
      stable.push(((r.readReg(0x76, 0x2d)?.[0] ?? 0) >> 4) & 1);
    }
    expect(stable).toEqual([0, 1, 1]);
  });

  it("read before new_data, field 0 still holds the previous measurement (the bench's stale read)", () => {
    const r = rig();
    const chip = new Bme688(0x76);
    r.bus.attach(chip);
    chip.setEnvironment({ celsius: 20 });
    r.writeReg(0x76, 0x74, 0x25);
    r.wait(20);
    const first = r.readReg(0x76, 0x22, 3);
    chip.setEnvironment({ celsius: 30 });
    r.writeReg(0x76, 0x74, 0x25);
    expect(r.readReg(0x76, 0x22, 3)).toEqual(first); // no wait: the old one
    r.wait(20);
    expect(r.readReg(0x76, 0x22, 3)).not.toEqual(first);
  });

  it("after a reset it answers (no NACK) but reads 0 for 0.22 ms", () => {
    const r = rig();
    r.bus.attach(new Bme688(0x76));
    r.writeReg(0x76, 0xe0, 0xb6);
    expect(r.readReg(0x76, 0xd0)).toEqual([0]);
    const ms = r.poll(0x76, 0xd0, (v) => v === 0x61);
    expect(ms).toBeLessThan(0.3);
  });

  it("in ideal mode the measurement is there at once, as before Etapa 18", () => {
    const r = rig("ideal");
    r.bus.attach(new Bme688(0x76));
    r.writeReg(0x76, 0x74, 0x25);
    expect(r.readReg(0x76, 0x1d)).toEqual([0x80]);
  });
});

describe("BMI270 with its measured times (Etapa 18.4)", () => {
  it("does not acknowledge its address for 1.8 ms after a reset", () => {
    const r = rig();
    r.bus.attach(new Bmi270(0x68));
    r.writeReg(0x68, 0x7e, 0xb6);
    expect(r.readReg(0x68, 0x00)).toBeNull();
    const nacks = r.log.filter((t) => !t.ack).length;
    expect(nacks).toBe(1);
    // Polled as the bench did, every 20 µs plus each poll's own bus time (~0.1 ms resolution).
    const ms = r.poll(0x68, 0x00, (v) => v === 0x24);
    expect(ms).toBeGreaterThan(1.7);
    expect(ms).toBeLessThan(1.95);
  });

  it("INTERNAL_STATUS reads 0 until 9.8 ms after INIT_CTRL, then the verdict on the upload", () => {
    const r = rig();
    r.bus.attach(new Bmi270(0x68));
    r.writeReg(0x68, 0x7c, 0x00);
    r.writeReg(0x68, 0x59, 0x01); // no file: init_err, but only after the chip has looked
    expect(r.readReg(0x68, 0x21)).toEqual([0]);
    const ms = r.poll(0x68, 0x21, (v) => v !== 0);
    expect(ms).toBeGreaterThan(9.7);
    expect(ms).toBeLessThan(9.9);
    expect(r.readReg(0x68, 0x21)).toEqual([0x02]);
  });

  it("the 8 KB file at 400 kHz costs ~184 ms of bus time in one transaction (the bench: 228.8 ms in bursts)", () => {
    const r = rig();
    r.bus.attach(new Bmi270(0x68));
    const t0 = r.clock.now();
    r.writeReg(0x68, 0x5e, ...new Array<number>(8192).fill(0));
    const ms = (r.clock.now() - t0) / 1000;
    expect(ms).toBeCloseTo(((10 + 9 * 8193 + 1) * 1000) / 400_000, 3);
  });
});

describe("BMM350 with its measured times (Etapa 18.4)", () => {
  /** Reads after the BMM350's two dummy bytes. */
  const bmmRead = (r: ReturnType<typeof rig>, reg: number, n = 1) => r.readReg(0x14, reg, n + 2)?.slice(2) ?? null;

  it("does not acknowledge its address for 2.05 ms after a reset", () => {
    const r = rig();
    r.bus.attach(new Bmm350(0x14));
    r.writeReg(0x14, 0x7e, 0xb6);
    expect(r.readReg(0x14, 0x00, 3)).toBeNull();
    r.wait(2.1);
    expect(bmmRead(r, 0x00)).toEqual([0x33]);
  });

  it("an OTP word is ready 0.27 ms after the command", () => {
    const r = rig();
    r.bus.attach(new Bmm350(0x14));
    r.writeReg(0x14, 0x50, 0x20 | 0x0d);
    expect(bmmRead(r, 0x55)).toEqual([0]);
    r.wait(0.3);
    expect(bmmRead(r, 0x55)).toEqual([1]);
  });

  it("a command sent while the PMU is busy with a bit reset is lost; after 12.5 ms it is taken", () => {
    const r = rig();
    const chip = new Bmm350(0x14);
    r.bus.attach(chip);
    r.writeReg(0x14, 0x06, 0x07); // bit reset
    expect((bmmRead(r, 0x07)?.[0] ?? 0) & 1).toBe(1);
    r.writeReg(0x14, 0x06, 0x01); // normal, too soon
    expect(chip.ignoredCommands).toBe(1);
    expect(chip.measuring).toBe(false);
    r.wait(12.6);
    expect((bmmRead(r, 0x07)?.[0] ?? 0) & 1).toBe(0);
    r.writeReg(0x14, 0x06, 0x01);
    expect(chip.measuring).toBe(true);
  });

  it("normal mode: first drdy after 18.1 ms, then each 9.96 ms at 100 Hz, cleared by reading the data", () => {
    const r = rig();
    r.bus.attach(new Bmm350(0x14));
    r.writeReg(0x14, 0x04, 0x04); // 100 Hz
    r.writeReg(0x14, 0x06, 0x01);
    const first = r.poll(0x14, 0x30, () => ((bmmRead(r, 0x30)?.[0] ?? 0) & 0x04) !== 0);
    expect(first).toBeGreaterThan(17.9);
    expect(first).toBeLessThan(18.3);
    bmmRead(r, 0x30, 13); // INT_STATUS and the data: drdy goes
    expect((bmmRead(r, 0x30)?.[0] ?? 0) & 0x04).toBe(0);
    // The period between two detections, each read clearing drdy.
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      r.poll(0x14, 0x30, () => ((bmmRead(r, 0x30)?.[0] ?? 0) & 0x04) !== 0);
      seen.push(r.clock.now() / 1000);
      bmmRead(r, 0x30, 13);
    }
    const period = ((seen[2] ?? 0) - (seen[0] ?? 0)) / 2;
    expect(period).toBeGreaterThan(9.8);
    expect(period).toBeLessThan(10.1);
  });

  it("left alone for minutes, the periods are skipped, not replayed", () => {
    const r = rig();
    r.bus.attach(new Bmm350(0x14));
    r.writeReg(0x14, 0x06, 0x01);
    r.wait(10 * 60_000);
    expect((bmmRead(r, 0x30)?.[0] ?? 0) & 0x04).toBe(0x04);
  });
});
