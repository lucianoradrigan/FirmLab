import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import type { PinState } from "../types.ts";
import { createDevice, KEYPAD_KEYS, ldrVolts, motorFromPins, servoFromPin } from "./index.ts";

// Etapa 23.2: the parts' Uno examples (packs/firmware/parts, `make parts-fixtures`) on avr8js,
// against the parts' behaviour models: the evidence for «Pruébalo» in each part's page.

const hex = (id: string) => readFileSync(new URL(`../../fixtures/parts/${id}.hex`, import.meta.url), "utf8");
const MS = CLOCK_HZ / 1000;

function boot(id: string) {
  const serial: number[] = [];
  const last = new Map<string, PinState>();
  const machine = new AvrMachine(parseIntelHex(hex(id)), {
    serial: (b) => serial.push(b),
    pin: (name, state) => last.set(name, state),
  });
  return { machine, last, text: () => String.fromCharCode(...serial), run: (ms: number) => machine.run(ms * MS) };
}

describe("the parts' examples on the Uno (Etapa 23.2)", () => {
  it("servo: Timer1 gives 50 Hz on D9 and the arm follows the pulse", () => {
    const { last, text, run } = boot("servo");
    run(120);
    expect(servoFromPin(last.get("PB1"))).toMatchObject({ angle: 0, warning: null });
    run(1000);
    const s = servoFromPin(last.get("PB1"));
    expect(s.hz).toBeCloseTo(50, 0);
    expect(s.angle).toBeCloseTo(60, 0);
    expect(text()).toContain("angulo: 60");
  });

  it("DC motor: the driver's pins turn the wheel both ways", () => {
    const { last, run } = boot("dc-motor");
    const motor = () => motorFromPins({ in1: last.get("PD4"), in2: last.get("PD3"), pwm: last.get("PD5"), stby: last.get("PD2") });
    run(1600); // third step: 255 forward
    expect(motor()).toMatchObject({ mode: "cw", speed: 1 });
    run(1400); // fifth step: -128
    expect(motor().mode).toBe("ccw");
    expect(motor().speed).toBeCloseTo(0.5, 1);
  });

  it("HC-SR04: the echo of 37 cm prints 37 cm", () => {
    const { machine, text, run } = boot("hc-sr04");
    const dev = createDevice("hc-sr04", { TRIG: "PB4", ECHO: "PB3" }, machine.pinIo());
    dev?.input({ cm: 37 });
    run(500);
    expect(text()).toContain("distancia: 37 cm");
    expect(dev?.poll()).toMatchObject({ cm: 37, outOfRange: false, shortTriggers: 0 });
    // pulseIn() counts a loop with millis() interrupting it (about 4 µs each 1.024 ms, as on the
    // chip): a long echo reads up to 1 cm short.
    dev?.input({ cm: 150 });
    run(500);
    const cms = [...text().matchAll(/distancia: (\d+) cm/g)].map((m) => Number(m[1]));
    expect(Math.abs((cms[cms.length - 1] ?? 0) - 150)).toBeLessThanOrEqual(1);
  });

  it("keypad: a click on 5 and on # is read by the scan", () => {
    const { machine, text, run } = boot("keypad-4x4");
    const pins = { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PC0", C2: "PC1", C3: "PC2", C4: "PC3" };
    const dev = createDevice("keypad", pins, machine.pinIo());
    const keys = KEYPAD_KEYS.flat() as string[];
    run(50);
    dev?.input({ key: keys.indexOf("5") });
    run(100);
    dev?.input({ key: -1 });
    run(100);
    dev?.input({ key: keys.indexOf("#") });
    run(100);
    expect(text()).toContain("tecla: 5\r\ntecla: #");
  });

  it("WS2812B: the assembly meets the datasheet's times and the strip shows the dot", () => {
    const { machine, text, run } = boot("ws2812b-strip");
    const dev = createDevice("ws2812", { DIN: "PD6" }, machine.pinIo(), { leds: 8 });
    run(600);
    const state = dev?.poll();
    expect(state).toMatchObject({ problem: "" });
    const colors = (state?.["colors"] ?? []) as number[];
    // Three frames: the dot (orange) is on LED 2; the rest dim blue.
    expect(colors.slice(6, 9)).toEqual([40, 10, 0]);
    expect(colors.slice(0, 3)).toEqual([0, 0, 4]);
    expect(text()).toContain("led: 2");
  });

  it("LDR: the slider's voltage reads dark and light", () => {
    const { machine, text, run } = boot("ldr");
    machine.setInput("PC0", ldrVolts(0.5, 5));
    run(400);
    expect(text()).toContain("oscuro");
    machine.setInput("PC0", ldrVolts(500, 5));
    run(400);
    expect(text()).toContain("claro");
  });

  it("relay and buzzers show on their pins", () => {
    const relay = boot("relay");
    relay.run(500);
    expect(relay.last.get("PD7")).toEqual({ kind: "digital", level: 1 });
    const passive = boot("buzzer-passive");
    passive.run(250);
    const tone = passive.last.get("PB0");
    expect(tone?.kind).toBe("pwm");
    expect(tone?.kind === "pwm" && Math.abs(tone.hz - 262)).toBeLessThan(3);
    const active = boot("buzzer-active");
    active.run(80);
    expect(active.last.get("PB0")).toEqual({ kind: "digital", level: 1 });
  });
});
