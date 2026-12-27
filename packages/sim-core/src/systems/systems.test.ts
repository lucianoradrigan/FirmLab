import { describe, expect, it } from "vitest";
import { createDevice } from "../parts/devices.ts";
import { PID_START, type Sample, stepMetrics, stepPid } from "./control.ts";
import { quadrature, stepShaft } from "./encoder-motor.ts";
import { FakeIo } from "./fake-io.ts";
import { LINEAR_START, stepLinear } from "./linear.ts";
import { coilCurrent, gateTurnsOn, LOADS, openCoil } from "./mosfet.ts";
import { currentLimit, NEMA17, pulse, pulsePeriodUs, ROTOR_START, STEP_DRIVERS, STEPS_PER_TURN, trapezoid } from "./step-dir.ts";
import { HOT_BED, stepAnswer, ThermalPlant } from "./thermal.ts";

describe("a motor with a quadrature encoder (T2c.4)", () => {
  const pins = { AIN1: "1", AIN2: "2", PWMA: "3", STBY: "4", A: "a", B: "b" };
  const start = (cw: boolean) => {
    const io = new FakeIo();
    const dev = createDevice("encoder-motor", pins, io, {})!;
    io.set("4", 1);
    io.set(cw ? "1" : "2", 1);
    io.set("3", 1);
    return { io, dev };
  };
  it("A and B are a quarter of a period apart, and the direction swaps who leads", () => {
    expect([0, 1, 2, 3].map(quadrature)).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (const cw of [true, false]) {
      const { io } = start(cw);
      io.run(1.5);
      const from = io.driven.findIndex((d) => d.t > 1);
      const level = { a: 0, b: 0 } as Record<string, 0 | 1>;
      const leads = { a: [] as number[], b: [] as number[] } as Record<string, number[]>;
      for (const [i, d] of io.driven.entries()) {
        if (level[d.pin] === d.level) continue;
        level[d.pin] = d.level;
        if (i > from && d.level === 1) leads[d.pin]!.push(d.t);
      }
      const period = (leads["a"]!.at(-1)! - leads["a"]![0]!) / (leads["a"]!.length - 1);
      const b = leads["b"]!.find((t) => t > leads["a"]![0]!)!;
      const phase = (b - leads["a"]![0]!) / period;
      expect(phase, cw ? "cw" : "ccw").toBeCloseTo(cw ? 0.25 : 0.75, 1);
    }
  });
  it("counts four edges per pulse and settles at the speed the duty asks for", () => {
    const { io, dev } = start(true);
    io.burst("3", 0.5, 1.5);
    const s = dev.poll()!;
    expect(s["rpm"]).toBeGreaterThan(97);
    expect(s["rpm"]).toBeLessThan(103);
    expect(s["count"]).toBeCloseTo((s["turns"] as number) * 374 * 4, -1);
  });
  it("its step does not depend on how it is cut", () => {
    let many = { rpm: 0, turns: 0 };
    for (let i = 0; i < 1000; i++) many = stepShaft(many, 200, 0.12, 0.0003);
    const one = stepShaft({ rpm: 0, turns: 0 }, 200, 0.12, 0.3);
    expect(many.rpm).toBeCloseTo(one.rpm, 9);
    expect(many.turns).toBeCloseTo(one.turns, 9);
  });
});

describe("a control loop (T2c.5)", () => {
  /** A first-order motor, 200 rpm at full output, with a load that limits it. */
  const run = (windup: boolean) => {
    let pid = PID_START;
    let rpm = 0;
    const samples: Sample[] = [];
    // 250 rpm cannot be reached for 4 s; then 100 rpm
    for (let i = 0; i < 400; i++) {
      const t = i * 0.02;
      pid = stepPid(pid, t < 4 ? 250 : 100, rpm, 0.02, { kp: 0.004, ki: 0.03, kd: 0 }, { min: 0, max: 1, windup });
      rpm += (pid.out * 200 - rpm) * (1 - Math.exp(-0.02 / 0.12));
      if (t >= 4) samples.push({ t, value: rpm });
    }
    return samples;
  };
  it("wind-up keeps the motor at full speed long after the target came down; clamping cures it", () => {
    const late = (s: readonly Sample[]) => s.find((x) => x.value < 110)!.t - 4;
    expect(late(run(true))).toBeGreaterThan(1.5);
    expect(late(run(false))).toBeLessThan(0.6);
  });
  it("overshoot, rise, settling and final error of known responses", () => {
    const first: Sample[] = Array.from({ length: 1001 }, (_, i) => ({ t: i / 100, value: 50 + 50 * (1 - Math.exp(-i / 100)) }));
    const m = stepMetrics(first, 50, 100)!;
    expect(m.overshootPct).toBe(0);
    expect(m.riseS).toBeCloseTo(Math.log(9), 1);
    expect(m.settleS).toBeCloseTo(Math.log(20), 1);
    expect(m.finalError).toBeCloseTo(0, 1);
    // a second-order response with ζ = 0.5 overshoots by e^(−πζ/√(1−ζ²)) = 16.3 %
    const z = 0.5;
    const wd = Math.sqrt(1 - z * z);
    const second = Array.from({ length: 2001 }, (_, i) => ({ t: i / 100, value: 1 - Math.exp(-z * (i / 100)) * (Math.cos((wd * i) / 100) + (z / wd) * Math.sin((wd * i) / 100)) }));
    expect(stepMetrics(second, 0, 1)!.overshootPct).toBeCloseTo(100 * Math.exp((-Math.PI * z) / wd), 1);
    expect(stepMetrics([], 0, 1)).toBeNull();
  });
});

describe("a STEP/DIR driver (T2c.6)", () => {
  it("200 steps × 1/16 are 3200 pulses a turn, one every 312.5 µs at 60 rpm", () => {
    expect(STEPS_PER_TURN * 16).toBe(3200);
    expect(pulsePeriodUs(60, 16)).toBe(312.5);
  });
  it("the current limit comes from the reference voltage", () => {
    expect(currentLimit(STEP_DRIVERS.a4988, 0.544, 0.068)).toBeCloseTo(1, 9);
    expect(currentLimit(STEP_DRIVERS.drv8825, 0.5, 0.1)).toBeCloseTo(1, 9);
    // The TMC2209's sheet, page 52: RMS amps with VREF at 2.5 V or more.
    for (const [ohm, amps] of [[0.33, 0.66], [0.22, 0.96], [0.15, 1.35], [0.1, 1.92]] as const) expect(Math.abs(currentLimit(STEP_DRIVERS.tmc2209, 2.5, ohm) - amps)).toBeLessThan(0.011);
    expect(currentLimit(STEP_DRIVERS.tmc2209, 5, 0.1)).toBe(currentLimit(STEP_DRIVERS.tmc2209, 2.5, 0.1));
  });
  const go = (times: readonly number[]) => times.reduce((s, t) => pulse(s, t, 1, 1), ROTOR_START);
  it("above the starting rate, without a ramp it loses steps; with one it does not", () => {
    const rate = NEMA17.start * 3;
    const flat = go(Array.from({ length: 1000 }, (_, i) => i / rate));
    expect(flat.lost).toBeGreaterThan(900);
    const ramp = go(trapezoid(1000, rate, NEMA17.accel * 0.9));
    expect(ramp.lost).toBe(0);
    expect(ramp.position).toBe(1000);
  });
  it("the trapezoid makes every step, in order, never faster than asked", () => {
    const t = trapezoid(1000, 900, 2700);
    expect(t).toHaveLength(1000);
    for (let i = 1; i < t.length; i++) expect(t[i]! - t[i - 1]!).toBeGreaterThan(1 / 905);
  });
  it("in the engine: ENABLE high ignores the pulses, and a pulse shorter than the driver's minimum does not count", () => {
    const io = new FakeIo();
    const dev = createDevice("step-dir", { STEP: "s", DIR: "d", ENABLE: "e" }, io, { microsteps: 16 })!;
    io.set("d", 1);
    io.set("e", 1);
    io.burst("s", 0.5, 0.1);
    expect(dev.poll()!["position"]).toBe(0);
    io.set("e", 0);
    io.burst("s", 0.5, 0.1);
    expect(dev.poll()!["position"]).toBe(100);
    for (let i = 0; i < 10; i++) {
      io.set("s", 1);
      io.run(0.5e-6);
      io.set("s", 0);
      io.run(200e-6);
    }
    const s = dev.poll()!;
    expect(s["short"]).toBeGreaterThanOrEqual(10);
  });
});

describe("a coil on a MOSFET (T2c.7)", () => {
  const coil = LOADS.solenoid;
  it("its current rises to V/R in L/R, and dies through the diode", () => {
    expect(coilCurrent(0, true, 1, coil)).toBeCloseTo(0.5, 6);
    expect(coilCurrent(0, true, coil.henry / coil.ohms, coil)).toBeCloseTo(0.5 * (1 - Math.exp(-1)), 6);
    expect(coilCurrent(0.5, false, 0.02, coil)).toBe(0);
  });
  it("without the diode the drain goes to the MOSFET's breakdown with the coil's energy", () => {
    expect(openCoil(0.5, coil, true)).toEqual({ peakVolts: 12.7, energyMj: 0, harm: false });
    const bad = openCoil(0.5, coil, false);
    expect(bad.peakVolts).toBe(55);
    expect(bad.harm).toBe(true);
    // ½·L·I² = 6.25 mJ, and what the supply adds on the way
    expect(bad.energyMj).toBeCloseTo((6.25 * 55) / 43, 6);
    expect(openCoil(2, LOADS.heater, false).harm).toBe(false);
  });
  it("3.3 V does not turn an ordinary MOSFET on for sure", () => {
    expect(gateTurnsOn(3.3, false)).toBe(false);
    expect(gateTurnsOn(3.3, true)).toBe(true);
  });
  it("in the engine: one spike each time it opens without the diode", () => {
    const io = new FakeIo();
    const dev = createDevice("mosfet-load", { GATE: "g" }, io, { diode: 0 })!;
    for (let i = 0; i < 3; i++) {
      io.set("g", 1);
      io.run(0.05);
      io.set("g", 0);
      io.run(0.05);
    }
    expect(dev.poll()).toMatchObject({ spikes: 3, peakVolts: 55, ma: 0 });
    dev.input({ diode: 1 });
    io.set("g", 1);
    io.run(0.05);
    expect(dev.poll()).toMatchObject({ pulled: true, ma: 500 });
    io.set("g", 0);
    io.run(0.05);
    expect(dev.poll()).toMatchObject({ spikes: 0, peakVolts: 12.7 });
  });
});

describe("a linear actuator (T2c.8)", () => {
  it("runs to its mechanical end, where its current goes up", () => {
    let s = LINEAR_START;
    for (let i = 0; i < 4000; i++) s = stepLinear(s, 1, 0.001);
    expect(s.mm).toBe(50);
    expect(s.ma).toBe(650);
    expect(s.pushingS).toBeGreaterThan(1.9);
  });
  it("something in the way stops it from either side", () => {
    const go = (mm: number, drive: number) => {
      let s = { ...LINEAR_START, mm };
      for (let i = 0; i < 3000; i++) s = stepLinear(s, drive, 0.001, undefined, 30);
      return s;
    };
    expect(go(20, 1)).toMatchObject({ mm: 30, ma: 650 });
    expect(go(45, -1)).toMatchObject({ mm: 32, ma: 650 });
    expect(go(32, 1)).toMatchObject({ mm: 50 });
  });
  it("in the engine: closes a switch at each end, and says it is jammed when nobody stops it", () => {
    const io = new FakeIo();
    const dev = createDevice("linear-actuator", { IN1: "1", IN2: "2", HOME: "h", END: "e", SENSE: "a" }, io, {})!;
    io.set("1", 1);
    io.run(1.95);
    expect(io.driven.filter((d) => d.pin === "e").at(-1)!.level).toBe(0);
    expect(dev.poll()).toMatchObject({ end: true, jammed: false });
    io.run(1);
    expect(dev.poll()).toMatchObject({ jammed: true, jams: 1 });
    expect(io.analog.get("a")).toBeCloseTo(3.25, 1);
    dev.input({ switches: 0 });
    expect(io.driven.filter((d) => d.pin === "e").at(-1)!.level).toBe(1);
  });
});

describe("a heated plate (T2c.9)", () => {
  it("matches the analytic answer of a first order with a delay", () => {
    const p = new ThermalPlant(20);
    p.power = 1;
    for (let i = 1; i <= 200; i++) {
      p.advance(0.5);
      expect(p.sensed).toBeCloseTo(stepAnswer(i * 0.5, 1, 20, { ...HOT_BED, delayS: HOT_BED.delayS - 0.05 }), 6);
    }
  });
  it("gives the same in one step as in many", () => {
    const [a, b] = [new ThermalPlant(20), new ThermalPlant(20)];
    a.power = b.power = 0.5;
    a.advance(30);
    for (let i = 0; i < 3000; i++) b.advance(0.01);
    expect(a.plate).toBeCloseTo(b.plate, 6);
    expect(a.sensed).toBeCloseTo(b.sensed, 6);
  });
});
