import { emulatedBoard } from "../../../../packages/sim-core/src/devices/boards.ts";
import { DeviceHost } from "../../../../packages/sim-core/src/devices/host.ts";
import { createDevice, PagePlant } from "@firmlab/sim-core/parts";
import { describe, expect, it } from "vitest";
import { PI_DEVICES } from "@/features/emulator/pi/pi-board";
import { getBoard } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import { GUIDED } from "./guided";
import { FOC_LESSON } from "./lessons/foc";
import { SYSTEM_LESSONS } from "./lessons/systems";
import { alertsOf, PACK_LOADS, packAdvice, packFits, pidLine, SYSTEM_LABS } from "./system-labs";

// Línea T, T2c: the systems labs' data: each lesson has its plant, on pins once, and guided steps.

const io = { hz: 16e6, now: () => 0, level: () => null, watch: () => {}, drive: () => {}, volts: () => {}, attach: () => {}, at: () => {} };

describe("the systems labs", () => {
  it("each lesson has a plant that starts, its pins once, and its controls inside their range", () => {
    expect([...SYSTEM_LESSONS, FOC_LESSON].map((l) => l.id)).toEqual(Object.keys(SYSTEM_LABS));
    for (const [id, lab] of Object.entries(SYSTEM_LABS)) {
      const pins = Object.values(lab.device.pins);
      expect(new Set(pins).size, id).toBe(pins.length);
      // FOC-01's motor is not next to a CPU: its program runs as WebAssembly.
      if (lab.device.model !== "foc-motor") expect(createDevice(lab.device.model, lab.device.pins, io, lab.device.options), id).not.toBeNull();
      for (const c of lab.controls) if (c.kind === "slider") expect(c.initial >= c.min && c.initial <= c.max, `${id} ${c.id}`).toBe(true);
    }
  });
  it("on another board, the same plant runs in its engine or in the page", () => {
    for (const [id, lab] of Object.entries(SYSTEM_LABS))
      for (const o of lab.also ?? []) {
        expect(getBoard(o.board), id).toBeDefined();
        expect(Object.keys(o.pins)).toEqual(Object.keys(lab.device.pins));
        if (o.page) new PagePlant(lab.device.model, o.pins, lab.device.options);
        else if (o.board.startsWith("raspberry")) expect(PI_DEVICES.has(lab.device.model), id).toBe(true);
        else expect(new DeviceHost(emulatedBoard(o.board)).addPart(id, lab.device.model, o.pins, lab.device.options), `${id} ${o.board}`).toBe(true);
      }
  });
  it("are guided, with automatic checks and a safety note", () => {
    for (const l of [...SYSTEM_LESSONS, FOC_LESSON]) {
      const steps = GUIDED[l.id] ?? [];
      expect(steps.length, l.id).toBeGreaterThanOrEqual(4);
      expect(steps.filter((s) => s.check.kind === "serial").length, l.id).toBeGreaterThanOrEqual(1);
      for (const s of steps) if (s.check.kind === "serial") new RegExp(s.check.pattern);
      if (l.kind === "lesson") expect(l.note, l.id).toMatch(/[Nn]ever|[Aa]way|[Kk]eep/);
    }
  });
  it("reads the loop's lines and says what is wrong", () => {
    expect(pidLine("pid: 100 98.5 -42.0 n=12\r")).toEqual({ target: 100, measured: 98.5, output: -42 });
    expect(pidLine("ok sp 100")).toBeNull();
    expect(alertsOf({ flags: "over-current low", spikes: 0, lost: 0 })).toEqual(["overCurrent", "low"]);
    expect(alertsOf({ spikes: 3, jammed: true, lost: 16 })).toEqual(["spike", "jammed", "lost"]);
    expect(alertsOf({ phase: "lost", magnet: "weak", hz: 197 })).toEqual(["signalLost", "slowPwm", "badMagnet"]);
    expect(alertsOf({ crashes: 1, lost: 40 })).toEqual(["crashed"]);
    expect(alertsOf({})).toEqual([]);
  });
  it("the pack's table comes from the loads' ranges, and the servo's is the catalogue's", () => {
    const servo = catalog.module("servo")?.supply;
    expect(PACK_LOADS.find((l) => l.id === "servo")?.range).toEqual({ min: servo?.min, max: servo?.max });
    expect(packFits(3).map((f) => f.fit.level)).toEqual(["warn", "tight", "ok", "no", "no"]);
    expect(packAdvice(3, 3)).toMatchObject({ duty: 47, fuse: 5, minutes: 30 });
    expect(packAdvice(3, 40).fuse).toBeNull();
  });
});
