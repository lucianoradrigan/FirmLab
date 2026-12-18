import { describe, expect, it } from "vitest";
import { MODULES } from "@/platform/module-registry";
import { deviceOf, EXAMPLE_PINS, liveOf, type WiredPart } from "./live";

const wired = (id: string, board = "arduino-uno-r3"): WiredPart => {
  const module = MODULES.get(id);
  if (!module) throw new Error(id);
  return { id, module, pins: EXAMPLE_PINS[board]?.[id] ?? {} };
};

describe("a part on a running board (Etapa 23.2)", () => {
  it("only the parts that answer within cycles get a device", () => {
    expect(deviceOf(wired("hc-sr04"))?.model).toBe("hc-sr04");
    expect(deviceOf(wired("keypad-4x4"))?.model).toBe("keypad");
    expect(deviceOf(wired("ws2812b-strip"), 12)).toMatchObject({ model: "ws2812", options: { leds: 12 } });
    expect(deviceOf(wired("servo"))).toBeNull();
  });

  it("reads each part from its pins", () => {
    const pins = new Map([
      ["PB1", { kind: "pwm" as const, hz: 50, duty: 0.075 }],
      ["PD7", { kind: "digital" as const, level: 1 as const }],
      ["PB0", { kind: "pwm" as const, hz: 440, duty: 0.5 }],
    ]);
    expect(liveOf(wired("servo"), pins, null, null)).toMatchObject({ kind: "servo", state: { angle: 90 } });
    expect(liveOf(wired("relay"), pins, null, null)).toEqual({ kind: "relay", closed: true });
    expect(liveOf(wired("buzzer-passive"), pins, null, null)).toMatchObject({ kind: "buzzer", state: { hz: 440 } });
    expect(liveOf(wired("ws2812b-strip"), pins, { colors: [1, 2, 3, 4, 5, 6], frames: 2, problem: "", problemNs: 0 }, null)).toMatchObject({
      kind: "strip",
      leds: [
        { r: 1, g: 2, b: 3 },
        { r: 4, g: 5, b: 6 },
      ],
    });
    expect(liveOf(wired("ldr"), pins, null, null)).toEqual({ kind: "light", pin: "PC0" });
  });

  it("every part of the catalogue with a model has its Uno example's pins", () => {
    for (const m of MODULES.values()) {
      if (!m.simulation.part) continue;
      const pins = EXAMPLE_PINS["arduino-uno-r3"]?.[m.id] ?? {};
      expect(Object.keys(pins).sort(), m.id).toEqual(m.signals.map((s) => s.name).sort());
    }
  });
});
