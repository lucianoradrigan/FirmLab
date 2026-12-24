import { describe, expect, it } from "vitest";
import type { DeviceState } from "./devices.ts";
import { ClockIo } from "./clock-io.ts";
import { PagePlant } from "./page-plant.ts";

// Línea T, T2d: a plant fed by pin reports (a frequency and a duty) and by the page's clock.

const pulse = (us: number) => ({ kind: "pwm", hz: 50, duty: Math.round((us / 20000) * 1e4) / 1e4 }) as const;

describe("ClockIo", () => {
  it("turns a PWM report into its edges; a new duty waits for the next period", () => {
    const io = new ClockIo();
    const edges: [number, number | null][] = [];
    io.watch("4", (l, c) => edges.push([Math.round((c / io.hz) * 1e6), l]));
    io.advance(0.001);
    io.pwm("4", 50, 0.05);
    io.advance(0.01);
    io.pwm("4", 50, 0.1);
    io.advance(0.03);
    expect(edges).toEqual([[1000, 1], [2000, 0], [21000, 1], [23000, 0], [41000, 1]]);
    io.set("4", 0);
    io.advance(0.1);
    expect(edges.length).toBe(6);
  });
  it("a wave stopped and started again does not run twice", () => {
    const io = new ClockIo();
    let ups = 0;
    io.watch("4", (l) => (ups += l ?? 0));
    io.pwm("4", 50, 0.05);
    io.advance(0.005);
    io.set("4", 0);
    io.pwm("4", 50, 0.05);
    io.advance(0.1);
    expect(ups).toBe(1 + 6);
  });
});

describe("an ESC in the page (SYS-07 on the ESP32-S3)", () => {
  const run = (plant: PagePlant, seconds: number) => {
    let last: DeviceState = {};
    for (let i = 0; i < seconds * 20; i++) last = { ...last, ...plant.advance(0.05) };
    return last;
  };
  it("arms at minimum, turns at half throttle and stops without a signal", () => {
    const plant = new PagePlant("esc", { SIGNAL: "4" }, { kv: 1000, cells: 2 });
    expect(run(plant, 0.5)["phase"]).toBe("off");
    plant.pin("4", pulse(1000));
    expect(run(plant, 1.5)).toMatchObject({ phase: "ready", us: 1000 });
    plant.pin("4", pulse(1500));
    const s = run(plant, 2);
    expect(s).toMatchObject({ phase: "spinning", us: 1500 });
    expect(Math.abs((s["rpm"] as number) - 4200)).toBeLessThan(100);
    plant.pin("4", { kind: "digital", level: 0 });
    expect(run(plant, 3)["phase"]).toBe("lost");
  });
  it("a program that starts with throttle never arms it", () => {
    const plant = new PagePlant("esc", { SIGNAL: "4" });
    plant.pin("4", pulse(1300));
    expect(run(plant, 3)).toMatchObject({ phase: "noMinimum", rpm: 0 });
  });
  it("refuses a device that must answer the program", () => {
    expect(() => new PagePlant("encoder-motor", { A: "1", B: "2" })).toThrow("cannot run in the page");
  });
});
