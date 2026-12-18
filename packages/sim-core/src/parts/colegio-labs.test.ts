import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import type { PinState } from "../types.ts";
import { createDevice, KEYPAD_KEYS, ldrVolts, passiveBuzzerFromPin, servoFromPin } from "./index.ts";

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
