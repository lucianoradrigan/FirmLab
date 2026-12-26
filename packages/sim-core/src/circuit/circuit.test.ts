import { describe, expect, it } from "vitest";
import { type BootCircuit, bootMode, Circuit, crossesUp, type Element, GND, simulateBoot, THERMAL_VOLTS } from "./index.ts";

/** The plan's bar: 0.1 % of the exact solution. */
const near = (got: number, exact: number, scale = Math.abs(exact)) => expect(Math.abs(got - exact) / scale, `${got} against ${exact}`).toBeLessThan(1e-3);

describe("the solver against exact solutions (P4.1)", () => {
  it("dividers: the plan's table, and one loaded", () => {
    for (const [v, top, bottom, out] of [
      [8.4, 200e3, 100e3, 2.8],
      [12.6, 390e3, 100e3, (12.6 * 100) / 490],
      [12.6, 330e3, 100e3, (12.6 * 100) / 430],
    ] as const) {
      const s = new Circuit([
        { kind: "source", plus: "bat", minus: GND, volts: v, name: "bat" },
        { kind: "resistor", a: "bat", b: "pin", ohms: top },
        { kind: "resistor", a: "pin", b: GND, ohms: bottom },
      ]).dc();
      near(s.volts("pin"), out);
      near(s.amps("bat"), v / (top + bottom));
    }
    const loaded = new Circuit([
      { kind: "source", plus: "in", minus: GND, volts: 10, ohms: 50 },
      { kind: "resistor", a: "in", b: "out", ohms: 950 },
      { kind: "resistor", a: "out", b: GND, ohms: 1000 },
      { kind: "current", from: "out", to: GND, amps: 1e-3 },
    ]).dc();
    near(loaded.volts("out"), (10 / 1000 - 1e-3) / (2 / 1000));
  });

  it("an RC charges as V·(1 − e^(−t/RC)) and lets go as V·e^(−t/RC)", () => {
    const [R, C, V] = [10e3, 1e-6, 3.3];
    const run = new Circuit([
      { kind: "source", plus: "vdd", minus: GND, volts: V },
      { kind: "resistor", a: "vdd", b: "en", ohms: R },
      { kind: "capacitor", a: "en", b: GND, farads: C },
      { kind: "switch", a: "vdd", b: "none", closed: false },
    ]).run(0.05, 1e-4);
    for (const s of run) near(s.volts("en"), V * (1 - Math.exp(-s.t / (R * C))), V);
    // The plan's number: 0.75·VDD at 13.9 ms.
    const t = crossesUp(run, "en", 0.75 * V);
    near(t ?? 0, R * C * Math.log(4));
    expect((t ?? 0) * 1000).toBeCloseTo(13.86, 1);
    const down = new Circuit([
      { kind: "capacitor", a: "x", b: GND, farads: C, start: V },
      { kind: "resistor", a: "x", b: GND, ohms: R },
    ]).run(0.05, 1e-4);
    for (const s of down) near(s.volts("x"), V * Math.exp(-s.t / (R * C)), V);
  });

  it("an RC behind a ramp, and one whose switch closes half way", () => {
    const [R, C] = [1e3, 1e-6];
    const tau = R * C;
    const ramp = new Circuit([
      { kind: "source", plus: "in", minus: GND, volts: (t) => 1000 * t },
      { kind: "resistor", a: "in", b: "out", ohms: R },
      { kind: "capacitor", a: "out", b: GND, farads: C },
    ]).run(0.01, 2e-5);
    for (const s of ramp) near(s.volts("out"), 1000 * (s.t - tau * (1 - Math.exp(-s.t / tau))), 10);
    // A button through 100 Ω at 10 ms: the node falls to its divider with the two in parallel.
    const at = 0.01;
    const button = new Circuit([
      { kind: "source", plus: "in", minus: GND, volts: 5 },
      { kind: "resistor", a: "in", b: "out", ohms: R },
      { kind: "capacitor", a: "out", b: GND, farads: C },
      { kind: "resistor", a: "out", b: "k", ohms: 100 },
      { kind: "switch", a: "k", b: GND, closed: (t) => t >= at - 1e-9 },
    ]).run(0.012, 5e-6);
    const before = 5 * (1 - Math.exp(-at / tau));
    const low = 100.01;
    const end = (5 * low) / (R + low);
    const fast = ((R * low) / (R + low)) * C;
    for (const s of button.filter((x) => x.t > at + 1e-5)) near(s.volts("out"), end + (before - end) * Math.exp(-(s.t - at) / fast), 5);
  });

  it("a button straight on a capacitor empties it, and nothing rings afterwards", () => {
    const run = new Circuit([
      { kind: "source", plus: "in", minus: GND, volts: 3.3 },
      { kind: "resistor", a: "in", b: "en", ohms: 10e3 },
      { kind: "capacitor", a: "en", b: GND, farads: 1e-6, start: 3.3 },
      { kind: "switch", a: "en", b: GND, closed: (t) => t >= 0.01 && t < 0.02 },
    ]).run(0.1, 2e-4);
    for (const s of run.filter((q) => q.t > 0.0104 && q.t < 0.0199)) expect(Math.abs(s.volts("en"))).toBeLessThan(1e-3);
    for (const s of run.filter((q) => q.t >= 0.0202)) near(s.volts("en"), 3.3 * (1 - Math.exp(-(s.t - 0.02) / 0.01)), 3.3);
  });

  it("a diode sits where its own curve crosses the resistor's line", () => {
    for (const [V, R, is, n] of [[5, 1000, 1e-14, 1], [3.3, 220, 1e-18, 2], [12, 10, 1e-9, 1.5]] as const) {
      // The exact point by bisection, independent of the solver.
      let [lo, hi] = [0, V];
      for (let k = 0; k < 200; k++) {
        const v = (lo + hi) / 2;
        if (is * (Math.exp(v / (n * THERMAL_VOLTS)) - 1) > (V - v) / R) hi = v;
        else lo = v;
      }
      const s = new Circuit([
        { kind: "source", plus: "in", minus: GND, volts: V, name: "in" },
        { kind: "resistor", a: "in", b: "a", ohms: R },
        { kind: "diode", anode: "a", cathode: GND, is, n },
      ]).dc();
      near(s.volts("a"), lo);
      near(s.amps("in"), (V - lo) / R);
    }
    const backwards = new Circuit([
      { kind: "source", plus: "in", minus: GND, volts: 5, name: "in" },
      { kind: "resistor", a: "in", b: "a", ohms: 1000 },
      { kind: "diode", anode: GND, cathode: "a" },
    ]).dc();
    near(backwards.volts("a"), 5);
  });

  it("the charge that leaves a source is the one its capacitor keeps", () => {
    const [R, C, V, h] = [100, 1e-6, 5, 1e-7];
    const run = new Circuit([
      { kind: "source", plus: "in", minus: GND, volts: V, name: "in" },
      { kind: "resistor", a: "in", b: "c", ohms: R },
      { kind: "capacitor", a: "c", b: GND, farads: C },
    ]).run(1.5e-3, h);
    let q = 0;
    for (let k = 1; k < run.length; k++) q += ((run[k]!.amps("in") + run[k - 1]!.amps("in")) / 2) * h;
    near(q, C * V);
  });

  it("refuses what has no meaning", () => {
    const r = (ohms: number): Element => ({ kind: "resistor", a: "x", b: GND, ohms });
    expect(() => new Circuit([r(0)])).toThrow();
    expect(() => new Circuit([r(-5)])).toThrow();
    expect(() => new Circuit([r(1)]).run(1, 0)).toThrow();
    expect(() => new Circuit([r(1)]).run(1, 1e-9)).toThrow();
    expect(() => new Circuit([{ kind: "source", plus: "x", minus: GND, volts: 5 }, { kind: "source", plus: "x", minus: GND, volts: 3 }]).dc()).toThrow();
  });
});

const GOOD: BootCircuit = { vdd: 3.3, riseS: 1e-3, enOhms: 10e3, enFarads: 1e-6, gpio0: { up: 10e3 }, gpio46: {}, gpio45: {}, untilS: 0.06 };

describe("how the module starts (P4.4)", () => {
  it("table 4-3", () => {
    expect([bootMode(true, false), bootMode(true, true), bootMode(false, false), bootMode(false, true)]).toEqual(["spi", "spi", "download", "undefined"]);
  });

  it("the recommended circuit boots from the flash about 14 ms after its supply", () => {
    const r = simulateBoot(GOOD);
    expect(r.faults).toEqual([]);
    expect(r.starts.map((s) => s.mode)).toEqual(["spi"]);
    expect((r.releasedAt ?? 0) * 1000).toBeGreaterThan(13.8);
    expect((r.releasedAt ?? 0) * 1000).toBeLessThan(15);
    expect(r.stable ?? 0).toBeGreaterThan(50e-6);
    // With the supply already up, the ideal 13.9 ms.
    expect((simulateBoot({ ...GOOD, riseS: 0 }).releasedAt ?? 0) * 1000).toBeCloseTo(13.86, 1);
  });

  it("BOOT held asks for a download; RESET pressed later starts again", () => {
    expect(simulateBoot({ ...GOOD, gpio0: { up: 10e3, held: () => true } }).starts[0]?.mode).toBe("download");
    const again = simulateBoot({ ...GOOD, untilS: 0.12, enHeld: (t) => t > 0.05 && t < 0.07, gpio0: { up: 10e3, held: (t) => t > 0.04 && t < 0.1 } });
    expect(again.starts.map((s) => s.mode)).toEqual(["spi", "download"]);
    expect(again.starts[1]?.t ?? 0).toBeGreaterThan(0.08);
  });

  it("names each fault", () => {
    expect(simulateBoot({ ...GOOD, enOhms: null }).faults).toContain("enFloating");
    expect(simulateBoot({ ...GOOD, enOhms: null }).starts).toEqual([]);
    expect(simulateBoot({ ...GOOD, enHeld: () => true }).faults).toContain("enNeverHigh");
    // Without its capacitor EN rises with the supply; a slow supply does the same to the usual RC.
    expect(simulateBoot({ ...GOOD, enFarads: null }).faults).toContain("enBeforeRails");
    expect(simulateBoot({ ...GOOD, riseS: 0.05, untilS: 0.2 }).faults).toContain("enBeforeRails");
    expect(simulateBoot({ ...GOOD, gpio45: { up: 10e3 } }).faults).toContain("gpio45High");
    // Espressif: no big capacitor on GPIO0, or it is still low when the chip looks.
    const slow = simulateBoot({ ...GOOD, gpio0: { up: 10e3, farads: 10e-6 }, untilS: 0.2 });
    expect(slow.starts[0]?.mode).not.toBe("spi");
    expect(slow.starts[0]?.gpio0 ?? 9).toBeLessThan(1);
    expect(simulateBoot({ ...GOOD, gpio0: { up: 10e3, held: (t) => t < 0.0155 } }).faults).toContain("strapMoves");
  });

  it("GPIO0 with nothing outside still boots: its own weak resistor holds it", () => {
    expect(simulateBoot({ ...GOOD, gpio0: {} }).starts[0]?.mode).toBe("spi");
  });
});
