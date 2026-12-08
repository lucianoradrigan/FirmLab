import { describe, expect, it } from "vitest";
import { type BehavioralFirmware, createBehavioralAdapter } from "./behavioral.ts";
import type { PinEvent, SerialChunk } from "./types.ts";

// A blinker: toggles PA5 every `period` ms, answers "period <ms>" over serial, halts on "crash".
interface Blink {
  readonly period: number;
  readonly since: number;
}
const blinker: BehavioralFirmware<Blink> = {
  boot: () => ({ state: { period: 500, since: 0 }, serial: [["boot", "info"]] }),
  advance: (state) => ({ state }),
  serialIn(state, text, at) {
    const [cmd, arg] = text.trim().split(" ");
    if (cmd === "crash") return { state, halt: "Error_Handler" };
    if (cmd === "period") return { state: { period: Number(arg), since: at }, serial: [[`period=${arg}`, "plain"]] };
    return { state, serial: [[`unknown: ${text}`, "warn"]] };
  },
  pins: (state, at) => ({
    PA5: { kind: "digital", level: Math.floor((at - state.since) / state.period) % 2 === 0 ? 1 : 0 },
  }),
};

describe("behavioral adapter", () => {
  it("boots on load, runs on virtual time and emits only pin changes", async () => {
    const sim = createBehavioralAdapter(blinker);
    const pins: PinEvent[] = [];
    const out: SerialChunk[] = [];
    sim.onPin((e) => pins.push(e));
    sim.onSerial((c) => out.push(c));
    await sim.load({ kind: "behavioral" });
    expect(sim.status()).toEqual({ state: "running" });
    expect(out.map((c) => c.text)).toEqual(["boot"]);
    sim.step(100);
    sim.step(100);
    sim.step(400);
    expect(sim.now()).toBe(600);
    expect(pins.map((e) => [e.at, e.state])).toEqual([
      [0, { kind: "digital", level: 1 }],
      [600, { kind: "digital", level: 0 }],
    ]);
    expect(sim.pins().get("PA5")).toEqual({ kind: "digital", level: 0 });
  });

  it("feeds serial input to the firmware at the current time", async () => {
    const sim = createBehavioralAdapter(blinker);
    const out: string[] = [];
    sim.onSerial((c) => out.push(c.text));
    await sim.load({ kind: "behavioral" });
    sim.step(250);
    sim.writeSerial("period 100");
    expect(sim.state()).toEqual({ period: 100, since: 250 });
    expect(out).toEqual(["boot", "period=100"]);
  });

  it("stops when the firmware halts, and reset boots it again from zero", async () => {
    const sim = createBehavioralAdapter(blinker);
    const statuses: string[] = [];
    sim.onStatus((s) => statuses.push(s.state));
    await sim.load({ kind: "behavioral" });
    sim.writeSerial("crash");
    expect(sim.status()).toEqual({ state: "halted", reason: "Error_Handler" });
    sim.step(1000);
    expect(sim.now()).toBe(0);
    sim.reset();
    expect(sim.status().state).toBe("running");
    expect(statuses).toEqual(["running", "halted", "running"]);
  });

  it("refuses a firmware image: that is an emulator's job", async () => {
    const sim = createBehavioralAdapter(blinker);
    await expect(
      sim.load({ kind: "firmware", board: "nucleo-g474re", format: "elf", url: "/x.elf" }),
    ).rejects.toThrow(/emulator|TS model/);
  });

  it("keeps delivering to other listeners when one throws", async () => {
    const sim = createBehavioralAdapter(blinker);
    const out: string[] = [];
    const quiet = console.error;
    console.error = () => {};
    sim.onSerial(() => {
      throw new Error("bad listener");
    });
    sim.onSerial((c) => out.push(c.text));
    await sim.load({ kind: "behavioral" });
    console.error = quiet;
    expect(out).toEqual(["boot"]);
  });
});
