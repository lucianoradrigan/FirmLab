import { describe, expect, it } from "vitest";
import { brightnessOf, kindOf, knobVolts, passes, projectStateOf } from "./bench-logic";

const snap = (lines: string[], pins: Record<string, Parameters<typeof brightnessOf>[0]>) => ({
  lines,
  pins: new Map(Object.entries(pins).flatMap(([k, v]) => (v ? [[k, v] as const] : []))),
});

describe("the Colegio bench", () => {
  it("draws the LED, the button and the knob itself, and the rest with the part pages' views", () => {
    expect(["led", "button", "potentiometer", "servo", "hc-sr04"].map(kindOf)).toEqual(["led", "button", "pot", "part", "part"]);
  });

  it("checks a step by the serial monitor, a pin, a brightness, a servo or a tone", () => {
    const s = snap(["Hola! Soy tu Arduino.", "LED encendido"], {
      PB5: { kind: "digital", level: 1 },
      PB1: { kind: "pwm", hz: 490, duty: 0.95 },
      PB0: { kind: "pwm", hz: 392, duty: 0.5 },
    });
    expect(passes({ kind: "serial", text: "led ENCENDIDO" }, s)).toBe(true);
    expect(passes({ kind: "serial", text: "apagado" }, s)).toBe(false);
    expect(passes({ kind: "pin", pin: "PB5", level: 1 }, s)).toBe(true);
    expect(passes({ kind: "pin", pin: "PB5", level: 0 }, s)).toBe(false);
    expect(passes({ kind: "brightness", pin: "PB1", min: 0.9, max: 1 }, s)).toBe(true);
    expect(passes({ kind: "tone", pin: "PB0", min: 380, max: 400 }, s)).toBe(true);
    expect(passes({ kind: "tone", pin: "PB0", min: 250, max: 270 }, s)).toBe(false);
    // 1500 µs at 50 Hz: the middle.
    const servo = snap([], { PB1: { kind: "pwm", hz: 50, duty: 0.075 } });
    expect(passes({ kind: "servo", pin: "PB1", min: 85, max: 95 }, servo)).toBe(true);
  });

  it("gives the knob's voltage, never exactly 1 V (the engine would read a digital level)", () => {
    expect(knobVolts(0)).toBe(0);
    expect(knobVolts(1023)).toBe(5);
    expect(knobVolts(204.6)).not.toBe(1);
    expect(knobVolts(5000)).toBe(5);
  });

  it("is a project of the Projects engine: the Uno and its parts", () => {
    const state = projectStateOf([{ id: "led", module: "led", pins: { ANODE: "PB5" } }]);
    expect(state.boards).toEqual(["arduino-uno-r3"]);
    expect(state.parts).toEqual([{ id: "led", module: "led", board: "arduino-uno-r3", pins: { ANODE: "PB5" } }]);
    expect(brightnessOf(undefined)).toBe(0);
  });
});
