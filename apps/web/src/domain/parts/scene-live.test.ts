import { Playback } from "@firmlab/sim-core";
import { describe, expect, it } from "vitest";
import { MODULES } from "@/platform/module-registry";
import { EXAMPLE_PINS } from "./live";
import { pinText, rgbLight, sceneFrom, sceneKey, type ScenePart, Shafts, waveOf } from "./scene-live";

const part = (id: string, pins = EXAMPLE_PINS["arduino-uno-r3"]?.[id] ?? {}): ScenePart => {
  const module = MODULES.get(id);
  if (!module) throw new Error(id);
  return { id, module, pins };
};
const digital = (level: 0 | 1) => ({ kind: "digital", level }) as const;
const pwm = (duty: number, hz = 490) => ({ kind: "pwm", hz, duty }) as const;

/** A run whose pins were these all along. */
function run(states: Record<string, ReturnType<typeof digital> | ReturnType<typeof pwm>>, until = 3000) {
  const playback = new Playback();
  playback.restart(0);
  for (const [pin, state] of Object.entries(states)) playback.pin({ pin, state, at: 0 }, 0);
  playback.sync(until, until);
  return { playback, shafts: new Shafts(playback) };
}
const at = (r: ReturnType<typeof run>, parts: ScenePart[], t = 2000) => sceneFrom(r.playback, r.shafts, parts, { from: t - 17, to: t }, new Map());

describe("what a scene shows of the parts (T2.3)", () => {
  it("an LED's light tells 10, 50 and 100 % apart, and a pulse shorter than a frame shows", () => {
    const led = { ...part("led"), pins: { ANODE: "PB1" } };
    const levels = [0.1, 0.5, 1].map((duty) => at(run({ PB1: pwm(duty) }), [led]).leds.get("led")?.level ?? 0);
    expect(levels[0]).toBeCloseTo(0.1);
    expect(levels[1]).toBeCloseTo(0.5);
    expect(levels[2]).toBeCloseTo(1);
  });

  it("a screen shows what the program wrote, and a dark OLED nothing", () => {
    const r = run({});
    const oled = part("ssd1306");
    const lcd = part("lcd-16x2-i2c");
    r.playback.device("ssd1306", { on: true, noPump: false, px: "80ff" }, 0);
    r.playback.device("lcd-16x2-i2c", { line1: "FirmLab         ", line2: "van 4 s         ", light: true }, 0);
    const scene = at(r, [oled, lcd], 3000);
    expect(scene.oled.get("ssd1306")).toBe("80ff");
    expect(scene.lcd.get("lcd-16x2-i2c")?.[0]?.trim()).toBe("FirmLab");
    r.playback.device("ssd1306", { on: false, noPump: false, px: "" }, 3500);
    const dark = at(r, [oled, lcd], 3500);
    expect(dark.oled.size).toBe(0);
    expect(sceneKey(dark)).not.toBe(sceneKey(scene));
  });

  it("the servo, the motor, the relay and the strip act", () => {
    const servo = part("servo");
    const relay = part("relay");
    const motor = part("dc-motor");
    const strip = part("ws2812b-strip");
    const p = motor.pins;
    const r = run({
      [servo.pins["SIGNAL"]!]: pwm(0.075, 50),
      [relay.pins["IN"]!]: digital(1),
      [p["AIN1"]!]: digital(1),
      [p["AIN2"]!]: digital(0),
      [p["PWMA"]!]: pwm(0.5),
      ...(p["STBY"] ? { [p["STBY"]]: digital(1) } : {}),
    });
    r.playback.device(strip.id, { colors: [0, 10, 0], frames: 1, problem: "", problemNs: 0 }, 0);
    const s = at(r, [servo, relay, motor, strip], 2950);
    expect(s.servos.get("servo")).toBe(90);
    expect(s.relays.get("relay")).toBe(true);
    expect(s.motors.get("dc-motor")?.rpm).toBeCloseTo(100, 0);
    expect(s.strips.get("ws2812b-strip")).toEqual([{ r: 0, g: 10, b: 0 }]);
    // A motor that turns is another frame; at rest, the same one.
    expect(sceneKey(at(r, [motor], 2017))).not.toBe(sceneKey(at(r, [motor], 2000 - 200)));
    r.shafts.setLoad("dc-motor", 1);
    r.playback.sync(10_000, 10_000);
    expect(at(r, [motor], 9000).motors.get("dc-motor")?.rpm).toBeCloseTo(0, 3);
  });

  it("a driver whose STBY is wired and never driven stays asleep (its pull-down)", () => {
    const motor = { ...part("dc-motor"), pins: { AIN1: "PD4", AIN2: "PD3", PWMA: "PD5", STBY: "PD2" } };
    const r = run({ PD4: digital(1), PD3: digital(0), PD5: pwm(1) });
    expect(at(r, [motor]).motors.get("dc-motor")).toMatchObject({ rpm: 0, mode: "standby" });
  });

  it("mixes an RGB LED's channels", () => {
    expect(rgbLight(1, 0.5, 0)).toEqual({ level: 1, color: "#ff8000" });
    expect(rgbLight(0, 0, 0.1)).toEqual({ level: 0.1, color: "#0000ff" });
    expect(rgbLight(0, 0, 0).level).toBe(0);
  });

  it("a signal's recent wave says where it was busy", () => {
    const playback = new Playback();
    playback.restart(0);
    for (let i = 0; i < 40; i++) playback.pin({ pin: "PB0", state: digital((i % 2) as 0 | 1), at: 500 + i }, 0);
    playback.sync(2000, 2000);
    const w = waveOf(playback, "PB0", 0, 1000, 10)!;
    expect(w.map((c) => c.busy)).toEqual([false, false, false, false, false, true, false, false, false, false]);
    expect(w[9]?.mean).toBe(1);
    expect(waveOf(playback, "PB5", 0, 1000, 10)).toBeNull();
    expect(pinText(pwm(0.25))).toBe("PWM 25 % · 490 Hz");
  });
});
