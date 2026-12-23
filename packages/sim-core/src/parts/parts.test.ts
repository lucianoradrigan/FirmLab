import { describe, expect, it } from "vitest";
import {
  activeBuzzerFromPin,
  cmFromEcho,
  createDevice,
  echoFor,
  keypadColumns,
  ldrOhms,
  ldrVolts,
  luxFromVolts,
  motorFromPins,
  passiveBuzzerFromPin,
  type PinIo,
  relayFromPin,
  servoFromPin,
  stripCurrentMa,
  type Ws2812Frame,
  Ws2812Decoder,
} from "./index.ts";

const pwm = (hz: number, duty: number) => ({ kind: "pwm" as const, hz, duty });
const lvl = (level: 0 | 1) => ({ kind: "digital" as const, level });

describe("part models (Etapa 23.2)", () => {
  it("servo: 1 ms is 0°, 1.5 ms the centre, 2 ms 180°; out of range is said", () => {
    expect(servoFromPin(pwm(50, 0.05)).angle).toBe(0);
    expect(servoFromPin(pwm(50, 0.075)).angle).toBe(90);
    expect(servoFromPin(pwm(50, 0.1)).angle).toBe(180);
    expect(servoFromPin(pwm(50, 0.12))).toMatchObject({ angle: 180, warning: "beyond-range" });
    expect(servoFromPin(pwm(50, 0.2), 45)).toMatchObject({ angle: 45, warning: "ignored" });
    expect(servoFromPin(pwm(490, 0.5), 30)).toMatchObject({ angle: 30, warning: "frame" });
    expect(servoFromPin(pwm(100, 0.15), null)).toMatchObject({ angle: null, warning: "frame" });
    expect(servoFromPin(lvl(1), 10)).toMatchObject({ angle: 10, warning: "not-pwm" });
  });

  it("motor: the TB6612FNG truth table", () => {
    expect(motorFromPins({ in1: lvl(1), in2: lvl(0), pwm: pwm(1000, 0.5) })).toMatchObject({ mode: "cw", speed: 0.5, rpm: 100 });
    expect(motorFromPins({ in1: lvl(0), in2: lvl(1), pwm: lvl(1) })).toMatchObject({ mode: "ccw", rpm: -200 });
    expect(motorFromPins({ in1: lvl(1), in2: lvl(1), pwm: lvl(1) }).mode).toBe("brake");
    expect(motorFromPins({ in1: lvl(0), in2: lvl(0), pwm: lvl(1) }).mode).toBe("stop");
    expect(motorFromPins({ in1: lvl(1), in2: lvl(0), pwm: lvl(0) }).mode).toBe("brake");
    expect(motorFromPins({ in1: lvl(1), in2: lvl(0), pwm: lvl(1), stby: lvl(0) }).mode).toBe("standby");
    expect(motorFromPins({ in1: lvl(1), in2: lvl(0), pwm: pwm(1000, 1) }).currentMa).toBe(150);
  });

  // Línea T, T0.5 (D5): the PWM on a direction pin, as many sketches do with an H-bridge.
  it("motor: a PWM on IN1 or IN2 alternates between two rows of the truth table", () => {
    // IN1 between H/L (CW) and L/L (stop): it drives half the time.
    expect(motorFromPins({ in1: pwm(490, 0.5), in2: lvl(0), pwm: lvl(1) })).toMatchObject({ mode: "cw", speed: 0.5, rpm: 100, basis: "in-pwm-coast" });
    expect(motorFromPins({ in1: lvl(0), in2: pwm(490, 0.25), pwm: lvl(1) })).toMatchObject({ mode: "ccw", speed: 0.25, rpm: -50, basis: "in-pwm-coast" });
    // IN2 high: IN1's PWM alternates H/H (brake) with L/H (CCW), so more duty is slower.
    expect(motorFromPins({ in1: pwm(490, 0.75), in2: lvl(1), pwm: lvl(1) })).toMatchObject({ mode: "ccw", speed: 0.25, basis: "in-pwm-brake" });
    expect(motorFromPins({ in1: lvl(1), in2: pwm(490, 0.25), pwm: lvl(1) })).toMatchObject({ mode: "cw", speed: 0.75, basis: "in-pwm-brake" });
    // PWMA still scales it, and standby or PWMA low still win.
    expect(motorFromPins({ in1: pwm(490, 0.5), in2: lvl(0), pwm: pwm(490, 0.5) }).speed).toBeCloseTo(0.25);
    expect(motorFromPins({ in1: pwm(490, 0.5), in2: lvl(0), pwm: lvl(1), stby: lvl(0) }).mode).toBe("standby");
    expect(motorFromPins({ in1: pwm(490, 0.5), in2: lvl(0), pwm: lvl(0) }).mode).toBe("brake");
    // Both at once: the drive left over is the difference of the duties.
    expect(motorFromPins({ in1: pwm(490, 0.75), in2: pwm(490, 0.25), pwm: lvl(1) })).toMatchObject({ mode: "cw", speed: 0.5, basis: "in-pwm-both" });
    expect(motorFromPins({ in1: pwm(490, 0.5), in2: pwm(490, 0.5), pwm: lvl(1) })).toMatchObject({ mode: "stop", speed: 0, basis: "in-pwm-both" });
    // Steady direction pins: the plain truth table; an unconnected pin is still unknown.
    expect(motorFromPins({ in1: lvl(1), in2: lvl(0), pwm: lvl(1) }).basis).toBe("table");
    expect(motorFromPins({ in2: lvl(0), pwm: lvl(1) }).mode).toBe("unknown");
  });

  it("relay and buzzers", () => {
    expect(relayFromPin(lvl(1)).closed).toBe(true);
    expect(relayFromPin(lvl(1), true).closed).toBe(false);
    expect(relayFromPin(undefined).closed).toBeNull();
    expect(activeBuzzerFromPin(lvl(1))).toMatchObject({ sounding: true });
    expect(activeBuzzerFromPin(lvl(0)).sounding).toBe(false);
    expect(passiveBuzzerFromPin(pwm(440, 0.5))).toMatchObject({ sounding: true, hz: 440 });
    expect(passiveBuzzerFromPin(lvl(1)).sounding).toBe(false);
    expect(passiveBuzzerFromPin(pwm(30_000, 0.5)).note).toBe("inaudible");
  });

  it("LDR: 10 kΩ at 10 lux, darker is higher, and the inverse gives the light back", () => {
    expect(ldrOhms(10)).toBeCloseTo(10_000);
    expect(ldrOhms(0)).toBe(1_000_000);
    expect(ldrOhms(100)).toBeLessThan(ldrOhms(10));
    expect(ldrVolts(10, 5)).toBeCloseTo(2.5);
    expect(luxFromVolts(ldrVolts(250, 3.3), 3.3)).toBeCloseTo(250, 3);
  });

  it("HC-SR04: 58 µs per cm, 2 cm to 4 m, and a trigger under 10 µs is ignored", () => {
    const e = echoFor(10, 34);
    expect(e && e.fallUs - e.riseUs).toBe(34 * 58);
    expect(cmFromEcho(34 * 58)).toBe(34);
    expect(echoFor(5, 34)).toBeNull();
    expect(echoFor(12, 600)).toMatchObject({ cm: 400, outOfRange: true });
  });

  it("keypad: the column of the held key follows its row", () => {
    expect(keypadColumns([0, 1, 1, 1], "2")).toEqual([1, 0, 1, 1]);
    expect(keypadColumns([1, 0, 1, 1], "2")).toEqual([1, 1, 1, 1]);
    expect(keypadColumns([1, 1, 1, 0], "D")).toEqual([1, 1, 1, 0]);
    expect(keypadColumns([0, 0, 0, 0], null)).toEqual([1, 1, 1, 1]);
    expect(keypadColumns([null, 1, 1, 1], "1")).toEqual([1, 1, 1, 1]);
  });
});

/** Bits sent with the given high times (ns) and a 1250 ns bit. */
function send(decoder: Ws2812Decoder, bits: number[], t0h = 400, t1h = 800, start = 0): number {
  let t = start;
  for (const b of bits) {
    decoder.edge(1, t);
    decoder.edge(0, t + (b ? t1h : t0h));
    t += 1250;
  }
  return t;
}
const byteBits = (v: number) => Array.from({ length: 8 }, (_, i) => (v >> (7 - i)) & 1);

describe("WS2812B decoder (Etapa 23.2)", () => {
  it("decodes GRB, high bit first, and latches on a long low", () => {
    const frames: Ws2812Frame[] = [];
    const d = new Ws2812Decoder((f) => frames.push(f));
    const t = send(d, [...byteBits(0x10), ...byteBits(0xff), ...byteBits(0x01), ...byteBits(0), ...byteBits(0), ...byteBits(0x80)]);
    d.idle(t + 60_000);
    expect(frames).toHaveLength(1);
    expect(frames[0]?.leds).toEqual([
      { g: 0x10, r: 0xff, b: 0x01 },
      { g: 0, r: 0, b: 0x80 },
    ]);
    expect(frames[0]?.problems).toEqual([]);
  });

  it("explains a high time outside both windows and a frame cut short", () => {
    const frames: Ws2812Frame[] = [];
    const d = new Ws2812Decoder((f) => frames.push(f));
    const t = send(d, byteBits(0xaa), 600, 1100);
    d.idle(t + 60_000);
    expect(frames[0]?.problems.map((p) => p.kind)).toEqual(["high", "partial"]);
    expect(stripCurrentMa([{ r: 255, g: 255, b: 255 }, { r: 0, g: 0, b: 0 }])).toBe(60);
  });
});

/** A PinIo over plain maps and a list of timed events, as the engine gives it. */
function fakeIo() {
  let now = 0;
  const levels = new Map<string, 0 | 1 | null>();
  const inputs = new Map<string, 0 | 1>();
  const watchers = new Map<string, ((l: 0 | 1 | null, c: number) => void)[]>();
  const events: { at: number; fn: () => void }[] = [];
  const io: PinIo = {
    hz: 16_000_000,
    now: () => now,
    level: (p) => levels.get(p) ?? null,
    watch: (p, fn) => watchers.set(p, [...(watchers.get(p) ?? []), fn]),
    drive: (p, l) => inputs.set(p, l),
    at: (c, fn) => events.push({ at: c, fn }),
  };
  return {
    io,
    inputs,
    set(pin: string, level: 0 | 1 | null, atCycle: number) {
      now = atCycle;
      levels.set(pin, level);
      for (const fn of watchers.get(pin) ?? []) fn(level, atCycle);
    },
    runUntil(cycle: number) {
      events.sort((a, b) => a.at - b.at);
      while (events.length && (events[0]?.at ?? Infinity) <= cycle) {
        const e = events.shift();
        now = e?.at ?? now;
        e?.fn();
      }
      now = cycle;
    },
  };
}

describe("devices next to the CPU (Etapa 23.2)", () => {
  it("HC-SR04 raises ECHO for 58 µs per cm after a 10 µs trigger", () => {
    const f = fakeIo();
    const dev = createDevice("hc-sr04", { TRIG: "PB1", ECHO: "PB0" }, f.io);
    dev?.input({ cm: 50 });
    f.set("PB1", 1, 1000);
    f.set("PB1", 0, 1000 + 160); // 10 µs at 16 MHz
    f.runUntil(1160 + 200 * 16 + 1);
    expect(f.inputs.get("PB0")).toBe(1);
    f.runUntil(1160 + (200 + 50 * 58) * 16 + 1);
    expect(f.inputs.get("PB0")).toBe(0);
    expect(dev?.poll()).toMatchObject({ echoUs: 2900, cm: 50, outOfRange: false });
  });

  it("keypad answers while the row is low", () => {
    const f = fakeIo();
    const dev = createDevice("keypad", { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PB0", C2: "PB1", C3: "PB2", C4: "PB3" }, f.io);
    dev?.input({ key: 5 }); // "5": row 2, column 2
    f.set("PD3", 0, 10);
    expect(f.inputs.get("PB1")).toBe(0);
    f.set("PD3", 1, 20);
    expect(f.inputs.get("PB1")).toBe(1);
    expect(dev?.poll()).toMatchObject({ pressed: "5", scanning: true });
  });

  it("WS2812 strip gets its colours from the edges on DIN", () => {
    const f = fakeIo();
    const dev = createDevice("ws2812", { DIN: "PD6" }, f.io, { leds: 2 });
    let c = 0;
    for (const b of [...byteBits(0), ...byteBits(0x40), ...byteBits(0)]) {
      f.set("PD6", 1, c);
      f.set("PD6", 0, c + (b ? 13 : 6));
      c += 20;
    }
    f.runUntil(c + 16 * 60);
    expect(dev?.poll()).toMatchObject({ colors: [0x40, 0, 0, 0, 0, 0], frames: 1, problem: "" });
  });
});
