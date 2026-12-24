import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import type { PinState } from "../types.ts";
import { createDevice, KEYPAD_KEYS, ldrVolts, motorFromPins, passiveBuzzerFromPin, servoFromPin, stripCurrentMa } from "./index.ts";

// Etapa 24.3: the ten Colegio projects COL-01…10 on the Uno (packs/firmware/arduino-uno-r3/labs,
// `make uno-fixtures`), driven as the Colegio bench drives them: every line and every part state a
// guided step checks has to come out of the real firmware here.

const MS = CLOCK_HZ / 1000;
function boot(lab: string) {
  const serial: number[] = [];
  const last = new Map<string, PinState>();
  const hex = readFileSync(new URL(`../../fixtures/uno/${lab}.hex`, import.meta.url), "utf8");
  const machine = new AvrMachine(parseIntelHex(hex), { serial: (b) => serial.push(b), pin: (name, state) => last.set(name, state) });
  const text = () => String.fromCharCode(...serial);
  return { machine, last, text, run: (ms: number) => machine.run(ms * MS), level: (pin: string) => { const s = last.get(pin); return s?.kind === "digital" ? s.level : null; } };
}

describe("the Colegio projects on the Uno (Etapa 24.3)", { timeout: 60_000 }, () => {
  it("COL-01 first LED: on one second, off one second", () => {
    const lab = boot("COL-01");
    lab.run(500);
    expect(lab.text()).toContain("Hola! Soy tu Arduino.");
    expect(lab.text()).toContain("LED encendido");
    expect(lab.level("PB5")).toBe(1);
    lab.run(1000);
    expect(lab.text()).toContain("LED apagado");
    expect(lab.level("PB5")).toBe(0);
  });

  it("COL-02 traffic light: red, then green, then amber, one at a time", () => {
    const lab = boot("COL-02");
    lab.run(500);
    expect(lab.text()).toContain("semaforo: ROJO");
    expect([lab.level("PB4"), lab.level("PB3"), lab.level("PB2")]).toEqual([1, 0, 0]);
    lab.run(4000);
    expect(lab.text()).toContain("semaforo: VERDE");
    expect([lab.level("PB4"), lab.level("PB3"), lab.level("PB2")]).toEqual([0, 0, 1]);
    lab.run(4000);
    expect(lab.text()).toContain("semaforo: AMARILLO");
    expect(lab.level("PB3")).toBe(1);
  });

  it("COL-03 button: each press toggles the LED, once per press", () => {
    const lab = boot("COL-03");
    lab.machine.setInput("PD2", 1);
    lab.run(200);
    const press = () => {
      lab.machine.setInput("PD2", 0);
      lab.run(150);
      lab.machine.setInput("PD2", 1);
      lab.run(150);
    };
    press();
    expect(lab.text()).toContain("boton apretado 1 veces - LED encendido");
    expect(lab.level("PB5")).toBe(1);
    press();
    expect(lab.text()).toContain("boton apretado 2 veces - LED apagado");
    expect(lab.level("PB5")).toBe(0);
    expect(lab.text()).not.toContain("3 veces");
  });

  it("COL-04 knob: the brightness follows the knob", () => {
    const lab = boot("COL-04");
    lab.machine.setInput("PC0", 2.5);
    lab.run(500);
    expect(lab.text()).toMatch(/perilla: 51\d {2}brillo: 12\d/);
    const half = lab.last.get("PB1");
    expect(half?.kind).toBe("pwm");
    expect(half?.kind === "pwm" ? half.duty : 0).toBeCloseTo(0.5, 1);
    lab.machine.setInput("PC0", 4.99);
    lab.run(500);
    expect(lab.text()).toMatch(/brillo: 25[45]/);
  });

  it("COL-05 night light: dark turns the LED on, light turns it off", () => {
    const lab = boot("COL-05");
    lab.machine.setInput("PC0", ldrVolts(500, 5));
    lab.run(700);
    expect(lab.text()).toContain("hay luz: LED apagado");
    expect(lab.level("PB5")).toBe(0);
    lab.machine.setInput("PC0", ldrVolts(1, 5));
    lab.run(700);
    expect(lab.text()).toContain("oscuro: LED encendido");
    expect(lab.level("PB5")).toBe(1);
  });

  it("COL-06 melody: each note sounds at its frequency", () => {
    const lab = boot("COL-06");
    lab.run(200);
    expect(lab.text()).toContain("nota: 262 Hz");
    const buzzer = passiveBuzzerFromPin(lab.last.get("PB0"));
    expect(buzzer.sounding).toBe(true);
    expect(buzzer.hz).toBeGreaterThan(255);
    expect(buzzer.hz).toBeLessThan(270);
    lab.run(1000);
    expect(lab.text()).toContain("nota: 392 Hz");
    lab.run(3000);
    expect(lab.text()).toContain("silencio");
  });

  it("COL-07 arm: the servo library moves it to 0, 90 and 180 degrees", () => {
    const lab = boot("COL-07");
    lab.run(600);
    expect(lab.text()).toContain("brazo: 0 grados");
    expect(servoFromPin(lab.last.get("PB1")).angle).toBe(0);
    lab.run(1000);
    expect(lab.text()).toContain("brazo: 90 grados");
    expect(servoFromPin(lab.last.get("PB1")).angle).toBeCloseTo(90, 0);
    lab.run(1000);
    expect(servoFromPin(lab.last.get("PB1"))).toMatchObject({ angle: 180, warning: null });
  });

  it("COL-08 distance: measures in cm and warns when something is very close", () => {
    const lab = boot("COL-08");
    const sonar = createDevice("hc-sr04", { TRIG: "PB4", ECHO: "PB3" }, lab.machine.pinIo());
    sonar?.input({ cm: 50 });
    lab.run(800);
    expect(lab.text()).toMatch(/distancia: (49|50|51) cm/);
    sonar?.input({ cm: 6 });
    lab.run(800);
    expect(lab.text()).toMatch(/distancia: [5-7] cm {2}MUY CERCA!/);
  });

  // Línea T, T2b.10: the extra projects.
  it("COL-11 lamp: the knob goes from red through green to blue", () => {
    const lab = boot("COL-11");
    const duty = (pin: string) => {
      const s = lab.last.get(pin);
      return s?.kind === "pwm" ? s.duty : s?.kind === "digital" ? s.level : 0;
    };
    lab.machine.setInput("PC0", 0.001);
    lab.run(400);
    expect(lab.text()).toContain("Lampara lista");
    expect([duty("PB1"), duty("PB2"), duty("PB3")].map((d) => Math.round(d))).toEqual([1, 0, 0]);
    lab.machine.setInput("PC0", 2.499);
    lab.run(400);
    expect([duty("PB1"), duty("PB2"), duty("PB3")].map((d) => Math.round(d))).toEqual([0, 1, 0]);
    lab.machine.setInput("PC0", 4.999);
    lab.run(400);
    expect([duty("PB1"), duty("PB2"), duty("PB3")].map((d) => Math.round(d))).toEqual([0, 0, 1]);
  });

  it("COL-12 rainbow strip: eight colours, dim enough for the USB, and the button changes the drawing", () => {
    const lab = boot("COL-12");
    lab.machine.setInput("PD2", 1);
    const strip = createDevice("ws2812", { DIN: "PD6" }, lab.machine.pinIo(), { leds: 8 })!;
    lab.run(300);
    const rainbow = strip.poll()!;
    expect(rainbow["problem"]).toBe("");
    const colors = rainbow["colors"] as readonly number[];
    const leds = Array.from({ length: 8 }, (_, i) => ({ r: colors[i * 3]!, g: colors[i * 3 + 1]!, b: colors[i * 3 + 2]! }));
    expect(new Set(leds.map((c) => `${c.r},${c.g},${c.b}`)).size).toBe(8);
    expect(stripCurrentMa(leds)).toBeLessThan(80);
    const press = () => {
      lab.machine.setInput("PD2", 0);
      lab.run(120);
      lab.machine.setInput("PD2", 1);
      lab.run(120);
    };
    press();
    expect(lab.text()).toContain("dibujo: punto");
    press();
    expect(lab.text()).toContain("dibujo: apagada");
    expect((strip.poll()!["colors"] as readonly number[]).every((v) => v === 0)).toBe(true);
  });

  it("a button without its wires is not a pressed button: the pin reads its pull-up", () => {
    const lab = boot("COL-12");
    lab.run(500);
    expect(lab.text()).toContain("dibujo: arcoiris");
    expect(lab.text()).not.toContain("punto");
  });

  it("COL-13 fan: the knob sets the speed, and near zero it is off", () => {
    const lab = boot("COL-13");
    const motor = () => motorFromPins({ in1: lab.last.get("PD4"), in2: lab.last.get("PD3"), pwm: lab.last.get("PD5"), stby: lab.last.get("PD2") });
    lab.machine.setInput("PC0", 4.999);
    lab.run(600);
    expect(lab.text()).toContain("ventilador: 100 %");
    expect(motor()).toMatchObject({ mode: "cw", speed: 1 });
    lab.machine.setInput("PC0", 2.5);
    lab.run(600);
    expect(motor().speed).toBeCloseTo(0.5, 1);
    lab.machine.setInput("PC0", 0.3);
    lab.run(600);
    expect(lab.text()).toContain("ventilador: apagado");
    expect(motor().speed).toBe(0);
  });

  it.each([[1, 1], [2, 6 / 8.4], [3, 6 / 12.6]] as const)("COL-13 with a %iS LiPo: at the knob's end the PWM stays at what a 6 V motor takes", (cells, limit) => {
    const lab = boot(`lipo/COL-13-${cells}S`);
    const speed = () => motorFromPins({ in1: lab.last.get("PD4"), in2: lab.last.get("PD3"), pwm: lab.last.get("PD5"), stby: lab.last.get("PD2") }).speed;
    lab.machine.setInput("PC0", 4.999);
    lab.run(600);
    expect(lab.text()).toContain("ventilador: 100 %");
    expect(speed()).toBeLessThanOrEqual(limit + 1e-9);
    expect(speed()).toBeGreaterThan(limit - 0.01);
    lab.machine.setInput("PC0", 0.05);
    lab.run(600);
    expect(lab.text()).toContain("ventilador: apagado");
    expect(speed()).toBe(0);
  });

  it("COL-14 sliding door: opens when something comes, closes the next time, and loses no step", () => {
    const lab = boot("COL-14");
    const io = lab.machine.pinIo();
    const sonar = createDevice("hc-sr04", { TRIG: "PB4", ECHO: "PD7" }, io)!;
    const door = createDevice("stepper", { IN1: "PB0", IN2: "PB1", IN3: "PB2", IN4: "PB3" }, io)!;
    sonar.input({ cm: 100 });
    lab.run(500);
    expect(lab.text()).toContain("puerta: CERRADA");
    sonar.input({ cm: 8 });
    lab.run(3200);
    expect(lab.text()).toContain("puerta: ABIERTA");
    const open = door.poll()!;
    // Two coils at a time: each step of the library is two half steps.
    expect(Math.abs(Number(open["half"]) - 2048)).toBeLessThanOrEqual(2);
    expect(open).toMatchObject({ lost: 0, problem: "", coils: 0 });
    sonar.input({ cm: 100 });
    lab.run(500);
    sonar.input({ cm: 8 });
    lab.run(3200);
    expect(Math.abs(Number(door.poll()!["half"]))).toBeLessThanOrEqual(2);
  });

  it("COL-09 alarm: the right code switches it off, a wrong one sounds low", () => {
    const lab = boot("COL-09");
    const pins = { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PC0", C2: "PC1", C3: "PC2", C4: "PC3" };
    const pad = createDevice("keypad", pins, lab.machine.pinIo());
    const keys = KEYPAD_KEYS.flat() as string[];
    const type = (s: string) => {
      for (const k of s) {
        pad?.input({ key: keys.indexOf(k) });
        lab.run(120);
        pad?.input({ key: -1 });
        lab.run(120);
      }
    };
    lab.run(100);
    expect(lab.text()).toContain("alarma: ACTIVADA");
    type("99#");
    expect(lab.text()).toContain("clave: **");
    expect(lab.text()).toContain("clave incorrecta");
    lab.run(700);
    type("1234#");
    expect(lab.text()).toContain("clave correcta: alarma DESACTIVADA");
    expect(lab.text()).not.toContain("1234");
  });

  it("COL-10 barrier: a car opens it; it closes once the entrance is clear", () => {
    const lab = boot("COL-10");
    const sonar = createDevice("hc-sr04", { TRIG: "PB4", ECHO: "PB3" }, lab.machine.pinIo());
    sonar?.input({ cm: 120 });
    lab.run(800);
    expect(lab.text()).toContain("barrera lista: cerrada");
    expect(servoFromPin(lab.last.get("PB1")).angle).toBe(0);
    sonar?.input({ cm: 12 });
    lab.run(600);
    expect(lab.text()).toContain("barrera: ABIERTA, pase");
    expect(servoFromPin(lab.last.get("PB1")).angle).toBeCloseTo(90, 0);
    sonar?.input({ cm: 80 });
    lab.run(3000);
    expect(lab.text()).toContain("barrera: CERRADA");
    expect(servoFromPin(lab.last.get("PB1")).angle).toBe(0);
  });
});
