import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import { createDevice, type DeviceModel, type DeviceState } from "../parts/devices.ts";
import { type Sample, stepMetrics } from "./control.ts";
import { quadrature } from "./encoder-motor.ts";

// Línea T, T2c: the systems labs' real programs (packs/firmware/arduino-uno-r3/labs/SYS-0x, `make
// uno-fixtures`) with their plants, driven as the page drives them.

const MS = CLOCK_HZ / 1000;
export function boot(lab: string, model: DeviceModel, pins: Record<string, string>, options: Record<string, number> = {}) {
  const serial: number[] = [];
  const hex = readFileSync(new URL(`../../fixtures/uno/${lab}.hex`, import.meta.url), "utf8");
  const machine = new AvrMachine(parseIntelHex(hex), { serial: (b) => serial.push(b), pin: () => {} });
  const dev = createDevice(model, pins, machine.pinIo(), options)!;
  let state: DeviceState = dev.poll() ?? {};
  return {
    machine,
    dev,
    text: () => String.fromCharCode(...serial),
    say: (line: string) => machine.writeSerial([...`${line}\n`].map((c) => c.charCodeAt(0))),
    run: (ms: number) => machine.run(ms * MS),
    state: () => (state = dev.poll() ?? state),
  };
}

const ENCODER = { A: "PD2", B: "PD3", STBY: "PD6", AIN1: "PD7", AIN2: "PB0", PWMA: "PB1" };

describe("the systems labs on the Uno (T2c)", { timeout: 120_000 }, () => {
  it("SYS-01: names the pack, keeps the 6 V motor at 47 % of a full 3S, warns and cuts", () => {
    const lab = boot("SYS-01", "battery-pack", { LOAD: "PB1", VBAT: "PC0" }, { cells: 3 });
    lab.run(1000);
    expect(lab.text()).toContain("pack: 3S");
    expect(lab.text()).toMatch(/bateria: 12\.\d+ V, celda 4\.\d+ V, duty 47 %/);
    lab.dev.input({ soc: 0.02 });
    lab.run(1000);
    expect(lab.text()).toContain("bateria baja");
    lab.run(6000);
    expect(lab.text()).toContain("CORTE");
    expect(lab.text()).toMatch(/duty 0 %/);
    expect(lab.text()).not.toMatch(/pack: [12]S/);
    lab.dev.input({ cells: 1 });
    lab.run(1000);
    expect(lab.text()).toMatch(/pack: 1S[\s\S]*duty 100 %/);
  });

  it("SYS-02: the student's PID holds the speed under a load, and reports nothing lost", () => {
    const lab = boot("SYS-02", "encoder-motor", ENCODER);
    const samples: Sample[] = [];
    for (let t = 0; t < 2000; t += 20) {
      lab.run(20);
      samples.push({ t: t / 1000, value: lab.state()["rpm"] as number });
    }
    const m = stepMetrics(samples, 0, 100)!;
    expect(m.overshootPct).toBeLessThan(25);
    expect(m.settleS).toBeLessThan(1);
    expect(Math.abs(m.finalError)).toBeLessThan(1);
    lab.dev.input({ load: 0.35 });
    lab.run(60);
    expect(lab.state()["rpm"]).toBeLessThan(97);
    lab.run(1500);
    expect(Math.abs((lab.state()["rpm"] as number) - 100)).toBeLessThan(3);
    lab.say("sp -60");
    lab.run(1500);
    expect(lab.text()).toContain("ok sp -60");
    expect(Math.abs((lab.state()["rpm"] as number) + 60)).toBeLessThan(3);
  });

  it("SYS-02: with wind-up the motor stays fast long after the order came down", () => {
    const after = (windup: number) => {
      const lab = boot("SYS-02", "encoder-motor", ENCODER);
      lab.run(100);
      lab.say(`windup ${windup}`);
      lab.run(50);
      lab.say("sp 260"); // it only reaches 200
      lab.run(3000);
      lab.say("sp 80");
      let t = 0;
      while (t < 6000 && (lab.state()["rpm"] as number) > 90) {
        lab.run(20);
        t += 20;
      }
      return t;
    };
    const [bad, good] = [after(1), after(0)];
    expect(bad).toBeGreaterThan(2 * good);
    expect(good).toBeLessThan(700);
  });

  it("SYS-02: how many edges a second the Uno counts without losing one (docs/emulacion.md)", () => {
    // the lab's own program, with the loop and the monitor running, and an encoder at an exact rate
    const lost = (rate: number) => {
      const lab = boot("SYS-02", "encoder-motor", { A: "PC4", B: "PC5" });
      const io = lab.machine.pinIo();
      io.drive("PD2", 0);
      io.drive("PD3", 0);
      lab.run(150);
      const edges = Math.round(rate / 2);
      const from = io.now();
      for (let i = 1; i <= edges; i++)
        io.at(from + Math.round((i * io.hz) / rate), () => {
          const [a, b] = quadrature(i);
          io.drive("PD2", a);
          io.drive("PD3", b);
        });
      lab.run(800);
      const n = Number([...lab.text().matchAll(/n=(-?\d+)\r?\n/g)].at(-1)![1]);
      return edges - n;
    };
    const rates = [10_000, 80_000, 100_000, 120_000, 140_000, 160_000, 200_000];
    const table = rates.map(lost);
    console.log(rates.map((r, i) => `${r}/s −${table[i]}`).join("  "));
    expect(table[0]).toBe(0);
    expect(table[1]).toBe(0);
  });

  it("SYS-03: a turn is 3200 pulses; without a ramp it loses steps, with one it does not", () => {
    const lab = boot("SYS-03", "step-dir", { STEP: "PD3", DIR: "PB0", ENABLE: "PD7" }, { microsteps: 16 });
    lab.run(2000);
    expect(lab.text()).toContain("una vuelta = 3200 pulsos");
    expect(lab.text()).toContain("listo: 3200 pulsos");
    expect(lab.state()).toMatchObject({ position: 3200, lost: 0, short: 0 });
    lab.say("rampa 0");
    lab.run(100);
    lab.say("va 1");
    lab.run(2000);
    expect(lab.state()["asked"]).toBe(6400);
    expect(lab.state()["lost"]).toBeGreaterThan(1600);
    const [before, lost] = [lab.state()["position"] as number, lab.state()["lost"]];
    lab.say("rampa 1");
    lab.run(100);
    lab.say("va -1");
    lab.run(2000);
    expect(lab.state()).toMatchObject({ position: before - 3200, lost });
  });

  it("SYS-04: with the diode nothing breaks; without it every pulse of the holding PWM hits", () => {
    const lab = boot("SYS-04", "mosfet-load", { GATE: "PD6" });
    lab.run(3000);
    expect(lab.text()).toMatch(/plena corriente[\s\S]*sostiene con PWM[\s\S]*cerrada, ciclo 1/);
    expect(lab.state()).toMatchObject({ spikes: 0 });
    lab.dev.input({ diode: 0 });
    lab.run(3000);
    expect(lab.state()["spikes"]).toBeGreaterThan(300);
    expect(lab.state()["peakVolts"]).toBe(55);
  });

  it("SYS-04: the holding PWM keeps the plunger in with less current", () => {
    const lab = boot("SYS-04", "mosfet-load", { GATE: "PD6" });
    lab.run(735);
    const full = lab.state()["ma"] as number;
    expect(full).toBeGreaterThan(480);
    lab.run(400);
    expect(lab.state()["pulled"]).toBe(true);
    expect(lab.state()["ma"]).toBeLessThan(0.75 * full);
  });

  it("SYS-05: stops at each switch, and cuts by current when they are missing", () => {
    const pins = { IN1: "PD5", IN2: "PD6", HOME: "PD2", END: "PD3", SENSE: "PC0" };
    const lab = boot("SYS-05", "linear-actuator", pins);
    lab.run(7000);
    expect(lab.text()).toMatch(/final de afuera: detenido[\s\S]*final de adentro: detenido/);
    expect(lab.state()).toMatchObject({ jams: 0 });
    lab.dev.input({ switches: 0 });
    lab.run(5000);
    expect(lab.text()).toMatch(/ATASCO: \d+ mA/);
    expect(lab.state()).toMatchObject({ jams: 0, ma: 0 });
    lab.dev.input({ switches: 1 });
    lab.say("sigue");
    lab.run(500);
    expect(lab.text()).toContain("sigue, al reves");
  });

  it("SYS-06: the slow PID gets there with little overshoot; on-off keeps swinging", () => {
    const pins = { HEAT: "PB0", TEMP: "PC0" };
    const opts = { tau: 20, delay: 2 };
    const lab = boot("SYS-06", "thermal-plate", pins, opts);
    const late: number[] = [];
    let top = 0;
    for (let t = 0; t < 50; t++) {
      lab.run(1000);
      const c = lab.state()["sensed"] as number;
      top = Math.max(top, c);
      if (t > 36) late.push(c);
    }
    expect(top).toBeLessThan(66);
    expect(Math.max(...late) - Math.min(...late)).toBeLessThan(2.5);
    expect(Math.abs(late.reduce((a, b) => a + b, 0) / late.length - 60)).toBeLessThan(1);
    lab.say("todo 1");
    lab.run(8000);
    const swing: number[] = [];
    for (let t = 0; t < 14; t++) {
      lab.run(1000);
      swing.push(lab.state()["sensed"] as number);
    }
    expect(Math.max(...swing) - Math.min(...swing)).toBeGreaterThan(5);
  });
});
