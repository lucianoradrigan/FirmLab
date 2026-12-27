import { describe, expect, it } from "vitest";
import { tsVolts } from "./catalog-nodes.ts";
import { createDevice, type DeviceModel, type DeviceState, type PinIo } from "./devices.ts";

// Línea P, P6: the module and power labs' plants, against a board of plain pins with its own clock.
function bench(model: DeviceModel, pins: Record<string, string>, options: Record<string, number> = {}) {
  const levels = new Map<string, 0 | 1 | null>();
  const driven = new Map<string, 0 | 1>();
  const volts = new Map<string, number>();
  const watchers = new Map<string, ((level: 0 | 1 | null, cycle: number) => void)[]>();
  let t = 0;
  let queue: { at: number; fn: () => void }[] = [];
  const io: PinIo = {
    hz: 1e6,
    now: () => t,
    watch: (pin, fn) => void watchers.set(pin, [...(watchers.get(pin) ?? []), fn]),
    level: (pin) => levels.get(pin) ?? null,
    drive: (pin, level) => void driven.set(pin, level),
    volts: (pin, v) => void volts.set(pin, v),
    attach: () => undefined,
    at: (at, fn) => void queue.push({ at, fn }),
  };
  const device = createDevice(model, pins, io, options)!;
  let state: DeviceState = {};
  const run = (seconds: number) => {
    const end = t + seconds * io.hz;
    while (t < end) {
      t = Math.min(end, t + 10_000);
      const due = queue.filter((q) => q.at <= t).sort((a, b) => a.at - b.at);
      queue = queue.filter((q) => q.at > t);
      for (const q of due) q.fn();
      state = device.poll() ?? state;
    }
  };
  const put = (pin: string, level: 0 | 1) => {
    levels.set(pin, level);
    for (const fn of watchers.get(pin) ?? []) fn(level, t);
  };
  return { run, put, input: (v: Record<string, number>) => device.input(v), state: () => state, driven, volts };
}

describe("cell-node", () => {
  it("shows half the cell on the ADC only while the divider is connected and charged", () => {
    const b = bench("cell-node", { ADC: "1", DIV_ON: "2" }, { load: 0 });
    b.run(0.1);
    expect(b.volts.get("1")).toBeCloseTo(0, 3);
    b.put("2", 1);
    b.run(0.1);
    expect(b.volts.get("1")).toBeCloseTo(Number(b.state()["volts"]) / 2, 1);
    b.put("2", 0);
    b.run(0.1);
    expect(b.volts.get("1")).toBeLessThan(0.01);
  });
  it("sags under a load, and lets go when the program cuts it", () => {
    const b = bench("cell-node", { ADC: "1", LOAD_ON: "3" }, { always: 1, load: 2000, fast: 1 });
    b.run(0.1);
    const rest = Number(b.state()["volts"]);
    b.put("3", 1);
    b.run(0.1);
    expect(b.state()["ma"]).toBe(2000);
    expect(Number(b.state()["volts"])).toBeLessThan(rest - 0.05);
    b.put("3", 0);
    b.run(0.1);
    expect(b.state()["ma"]).toBe(0);
  });
  it("is cut by its protector in a short circuit, not by a peak", () => {
    const b = bench("cell-node", { ADC: "1" }, { always: 1, guard: 1, load: 1000, fast: 1 });
    b.run(0.2);
    expect(b.state()["trip"]).toBe("none");
    b.input({ load: 30_000 });
    b.run(0.2);
    expect(b.state()["trip"]).not.toBe("none");
    expect(b.state()["ma"]).toBe(0);
    // It stays open while the short is there, and closes once it is gone.
    b.input({ load: 0 });
    b.run(0.1);
    expect(b.state()["trip"]).toBe("none");
  });
});

describe("charge-node", () => {
  const pins = { PGOOD: "4", CHG: "5", CHG_OFF: "6", TS: "7", CELL: "8" };
  it("stops in the cold and goes on when the cell is warm again, as the BQ24074 does", () => {
    const b = bench("charge-node", pins, { chip: 2 });
    b.run(1);
    expect(b.state()["stage"]).toBe("current");
    expect([b.driven.get("4"), b.driven.get("5")]).toEqual([0, 0]);
    b.input({ celsius: -5 });
    b.run(1);
    expect(b.state()).toMatchObject({ stage: "cold", amps: 0 });
    expect(b.volts.get("7")).toBeGreaterThan(2);
    b.input({ celsius: 25 });
    b.run(1);
    expect(b.state()["stage"]).toBe("current");
  });
  it("obeys CHG_OFF, and says that there is no USB", () => {
    const b = bench("charge-node", pins, { chip: 2 });
    b.put("6", 1);
    b.run(0.5);
    expect(b.state()).toMatchObject({ stage: "stopped", amps: 0 });
    b.input({ supply: 0 });
    b.run(0.5);
    expect(b.state()["stage"]).toBe("noInput");
    expect(b.driven.get("4")).toBe(1);
  });
  it("puts STAT low, in the middle and high for charging, no cell and done (MCP73831)", () => {
    const b = bench("charge-node", { STAT: "1", USB: "2" });
    b.run(0.5);
    expect(b.volts.get("1")).toBeLessThan(0.1);
    expect(b.volts.get("2")).toBeCloseTo((5 * 18) / 28, 2);
    b.input({ cell: 0 });
    b.run(0.5);
    expect(b.volts.get("1")).toBeCloseTo(1.6, 2);
  });
  it("has the thermistor's limits of the BQ24074's sheet: 0.30 V hot and 2.10 V cold", () => {
    for (const [celsius, volts] of [[0, 2.1], [50, 0.3]] as const) expect(Math.abs(tsVolts(celsius) - volts), `${celsius} °C`).toBeLessThan(0.06);
  });
});

describe("fast-node", () => {
  it("needs a bus", () => expect(createDevice("fast-node", {}, { hz: 1, now: () => 0, watch: () => undefined, level: () => null, drive: () => undefined, at: () => undefined })).toBeNull());
  it("asks its charger for power, and never puts more than the cell takes", () => {
    const b = bench("fast-node", { CHG_ON: "4" }, { charger: 3 });
    b.put("4", 1);
    b.run(1);
    expect(Number(b.state()["inputVolts"])).toBeGreaterThan(5);
    expect(Number(b.state()["amps"])).toBeLessThanOrEqual(2.1);
  });
});

describe("fast-node, before its program and without it", () => {
  // The chip's own values are 2.048 A and charging: only its /CE pin, high by default, stops it.
  it("does not charge until CHG_ON is high, and stops as soon as it is let go", () => {
    const b = bench("fast-node", { CHG_ON: "4" }, { charger: 2 });
    b.run(1);
    expect(b.state()).toMatchObject({ stage: "stopped", amps: 0, inputVolts: 5 });
    b.put("4", 1);
    b.run(1);
    expect(Number(b.state()["amps"])).toBeGreaterThan(0.5);
    b.put("4", 0);
    b.run(1);
    expect(b.state()).toMatchObject({ stage: "stopped", amps: 0 });
  });
  it("without the wire of CHG_ON it does not charge at all", () => {
    const b = bench("fast-node", {}, { charger: 2 });
    b.run(1);
    expect(b.state()["amps"]).toBe(0);
  });
});

describe("qi-node", () => {
  it("gives power centred, and stops when moved away or with metal in between", () => {
    const b = bench("qi-node", { QI_ON: "1", STAT: "2" });
    b.run(0.5);
    expect(b.state()["link"]).toBe("ok");
    expect([b.driven.get("1"), b.driven.get("2")]).toEqual([0, 0]);
    b.input({ offset: 15 });
    b.run(0.5);
    expect(b.state()["link"]).toBe("far");
    expect(b.driven.get("1")).toBe(1);
    b.input({ offset: 0, metal: 1 });
    b.run(0.5);
    expect(b.state()).toMatchObject({ link: "metal", amps: 0 });
  });
});
