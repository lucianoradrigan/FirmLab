import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import type { PinState } from "../types.ts";
import { createDevice, KEYPAD_KEYS, ldrVolts, servoFromPin } from "./index.ts";

// Etapa 23.6: the project labs OBJ-01…06 on the Uno (packs/firmware/arduino-uno-r3/labs, `make
// uno-fixtures`), driven as the lab's preview drives them: every serial line a guided step checks
// for has to come out of the real firmware here.

const MS = CLOCK_HZ / 1000;
function boot(lab: string) {
  const serial: number[] = [];
  const last = new Map<string, PinState>();
  const hex = readFileSync(new URL(`../../fixtures/uno/${lab}.hex`, import.meta.url), "utf8");
  const machine = new AvrMachine(parseIntelHex(hex), { serial: (b) => serial.push(b), pin: (name, state) => last.set(name, state) });
  const text = () => String.fromCharCode(...serial);
  return { machine, last, text, run: (ms: number) => machine.run(ms * MS), angle: () => servoFromPin(last.get("PB1")).angle };
}

describe("the project labs on the Uno (Etapa 23.6)", { timeout: 60_000 }, () => {
  it("OBJ-01 barrier: a car that waits opens it; it closes once the entrance is clear", () => {
    const lab = boot("OBJ-01");
    const sonar = createDevice("hc-sr04", { TRIG: "PB4", ECHO: "PB3" }, lab.machine.pinIo());
    sonar?.input({ cm: 120 });
    lab.run(1000);
    expect(lab.text()).toMatch(/distancia: 1[12]\d cm/);
    expect(lab.angle()).toBe(0);
    sonar?.input({ cm: 25 }); // between the two limits: nothing changes
    lab.run(1500);
    expect(lab.text()).not.toContain("barrera: abierta");
    sonar?.input({ cm: 12 });
    lab.run(1500);
    expect(lab.text()).toMatch(/barrera: abierta \(1[12] cm\)/);
    expect(lab.angle()).toBe(90);
    sonar?.input({ cm: 80 });
    lab.run(3000);
    expect(lab.text()).toContain("barrera: se cierra");
    expect(lab.angle()).toBe(0);
  });

  it("OBJ-02 radar: each step reports angle and distance, and the sweep names the nearest point", () => {
    const lab = boot("OBJ-02");
    const sonar = createDevice("hc-sr04", { TRIG: "PB4", ECHO: "PB3" }, lab.machine.pinIo());
    // The preview's scene: a box between 40° and 60°, a wall at 150 cm elsewhere.
    let seen = -1;
    for (let t = 0; t < 7000; t += 20) {
      const a = Math.round(lab.angle() ?? 0);
      if (a !== seen) sonar?.input({ cm: a >= 40 && a <= 60 ? 35 : 150 });
      seen = a;
      lab.run(20);
    }
    expect(lab.text()).toMatch(/radar: 50 3[45]/);
    expect(lab.text()).toMatch(/barrido completo: 19 puntos; el mas cercano a 3[45] cm en 40 grados/);
    // There and back: the way back measures its own end too, so both sweeps have 19 points.
    expect(lab.text().match(/barrido completo: 19 puntos/g)?.length).toBeGreaterThanOrEqual(2);
    expect(lab.text()).not.toMatch(/barrido completo: 18 puntos/);
  });

  it("OBJ-03 lamp: darkness fades the strip in, the scenes change, light fades it out", () => {
    const lab = boot("OBJ-03");
    const strip = createDevice("ws2812", { DIN: "PD6" }, lab.machine.pinIo(), { leds: 8 });
    lab.machine.setInput("PC0", ldrVolts(500, 5));
    lab.run(1200);
    expect(lab.text()).toMatch(/luz: \d+ %/);
    lab.machine.setInput("PC0", ldrVolts(1, 5));
    lab.run(2000);
    expect(lab.text()).toContain("lampara: encendida");
    const on = strip?.poll();
    const colors = (on?.["colors"] ?? []) as number[];
    expect(on).toMatchObject({ problem: "" });
    expect(Math.max(...colors)).toBe(64); // warm white at a quarter: 255 × 64 / 255
    lab.run(17_000);
    expect(lab.text()).toContain("escena: arcoiris");
    lab.machine.setInput("PC0", ldrVolts(500, 5));
    lab.run(2500);
    expect(lab.text()).toContain("lampara: apagada");
    expect(Math.max(...((strip?.poll()?.["colors"] ?? []) as number[]))).toBe(0);
  });

  it("OBJ-04 lock: the right code opens it, three wrong ones block the keypad", () => {
    const lab = boot("OBJ-04");
    const pins = { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PC0", C2: "PC1", C3: "PC2", C4: "PC3" };
    const pad = createDevice("keypad", pins, lab.machine.pinIo());
    const keys = KEYPAD_KEYS.flat() as string[];
    const type = (s: string) => {
      for (const k of s) {
        pad?.input({ key: keys.indexOf(k) });
        lab.run(200);
        pad?.input({ key: -1 });
        lab.run(k === "#" ? 700 : 200); // a wrong code's low tone lasts 400 ms
      }
    };
    lab.run(100);
    type("1234#");
    expect(lab.text()).toContain("clave: ****");
    expect(lab.text()).toContain("cerradura: abierta");
    expect(lab.angle()).toBe(90);
    lab.run(5000);
    expect(lab.text()).toContain("cerradura: cerrada");
    type("0000#1111#2222#");
    expect(lab.text()).toContain("clave incorrecta (intento 3)");
    expect(lab.text()).toContain("teclado: bloqueado 10 s");
  });

  it("OBJ-05 light follower: the servo turns towards the brighter side and settles", () => {
    const lab = boot("OBJ-05");
    lab.machine.setInput("PC0", ldrVolts(300, 5)); // more light on the left (A0)
    lab.machine.setInput("PC1", ldrVolts(30, 5));
    lab.run(1500);
    expect(lab.angle()).toBeGreaterThan(110);
    lab.machine.setInput("PC0", ldrVolts(100, 5));
    lab.machine.setInput("PC1", ldrVolts(100, 5));
    lab.run(500);
    expect(lab.text()).toMatch(/luz centrada en \d+ grados/);
  });

  it("OBJ-06 door alarm: opening the door sounds the siren, closes the relay and sends a notice", () => {
    const lab = boot("OBJ-06");
    lab.machine.setInput("PD2", 0); // the door closed: the contact pulls D2 to GND
    lab.run(200);
    expect(lab.text()).toContain("alarma: armada");
    lab.machine.setInput("PD2", 1);
    lab.run(600);
    expect(lab.text()).toContain("ALARMA: puerta abierta");
    expect(lab.text()).toContain('aviso: firmlab/alarma {"puerta":"abierta","n":1}');
    expect(lab.last.get("PD7")).toEqual({ kind: "digital", level: 1 });
    expect(lab.last.get("PB0")?.kind).toBe("pwm");
    lab.machine.setInput("PD2", 0);
    lab.run(5600);
    expect(lab.text()).toContain("alarma: rearmada");
    expect(lab.text()).toContain("aviso #2 enviado: puerta cerrada");
    expect(lab.last.get("PD7")).toEqual({ kind: "digital", level: 0 });
  });
});

describe("the motor lab (Línea T, T6)", { timeout: 60_000 }, () => {
  it("OBJ-07 ramps, brakes, and stops before it turns the other way", () => {
    const lab = boot("OBJ-07");
    const levels = () => ["PD4", "PD3"].map((p) => { const s = lab.last.get(p); return s?.kind === "digital" ? s.level : null; }).join("");
    lab.run(200);
    lab.machine.writeSerial(new TextEncoder().encode("rampa 100\n"));
    lab.run(300);
    expect(lab.text()).not.toContain("rampa: lista en 100"); // it takes about a second
    lab.run(1200);
    expect(lab.text()).toContain("rampa: lista en 100");
    expect(levels()).toBe("10");
    lab.machine.writeSerial(new TextEncoder().encode("invertir\n"));
    lab.run(1300);
    expect(levels()).toBe("11"); // slowed down, now braking
    lab.run(500);
    expect(lab.text()).toContain("invertir: ahora al otro lado");
    expect(levels()).toBe("01");
  });
});
