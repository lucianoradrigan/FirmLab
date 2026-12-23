import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import { kitOf } from "@/platform/board-registry";
import type { PinState } from "@firmlab/sim-core";
import { EXAMPLES } from "../codegen/examples";
import type { Part, ProjectState } from "../integration";
import { partsLive } from "../parts/live";
import { liveNets } from "../schematic/live";
import { buildNetlist } from "../schematic/netlist";
import { along, assemblyLive, type BoardFacts, layoutAssembly, pinSpot, wirePoints } from "./assembly";
import { PI_HEADERS } from "@/platform/board-mechanics";

const facts = (id: string): BoardFacts | undefined => {
  const board = catalog.board(id);
  if (!board) return undefined;
  const kit = kitOf(id);
  const pi = PI_HEADERS.get(id);
  return { board, ...(kit ? { kit } : {}), ...(pi ? { piHeader: pi } : {}) };
};

describe("the 3D assembly (Etapa 20.6)", () => {
  it("places the Uno's pins from its kit, in the board frame", () => {
    const f = facts("arduino-uno-r3");
    if (!f) throw new Error("uno");
    // D13 (PB5) is on DIGITAL8, 5th pin from x = 21.336 mm, 2.54 mm from the top edge.
    const d13 = pinSpot(f, "PB5");
    expect(d13?.source).toBe("kit");
    expect(d13?.x).toBeCloseTo(21.336 + 4 * 2.54 - 68.58 / 2, 2);
    expect(d13?.z).toBeCloseTo(2.54 - 53.34 / 2, 2);
    // A0 (PC0) on ANALOG, the bottom edge.
    expect(pinSpot(f, "PC0")?.z).toBeCloseTo(50.8 - 53.34 / 2, 2);
  });

  it("places the Pi's pins from its mechanical drawing: GPIO2 is pin 3, on the inner row", () => {
    const f = facts("raspberry-pi-5");
    if (!f) throw new Error("pi");
    const gpio2 = pinSpot(f, "GPIO2");
    expect(gpio2?.source).toBe("mechanical");
    expect(gpio2?.x).toBeCloseTo(8.37 + 2.54 - 85 / 2, 2);
    expect(gpio2?.z).toBeCloseTo(4.77 - 56 / 2, 2);
  });

  it("estimates a drawn board's pins along its edges, and says so", () => {
    const f = facts("esp32-s3-devkitc1");
    if (!f) throw new Error("devkitc");
    const spot = pinSpot(f, "8");
    expect(spot?.source).toBe("estimated");
    expect(Math.abs(spot?.x ?? 99)).toBeLessThan(69 / 2);
    expect(pinSpot(f, "999")).toBeNull();
  });

  it("runs one wire per wired signal, from the board pin to the module's pin, coloured by its net's bus", () => {
    const ex = EXAMPLES["esp32"];
    if (!ex) throw new Error("example");
    const n = buildNetlist(ex.state, catalog, { boardName: (b) => b, partName: (m) => m });
    const a = layoutAssembly(ex.state, facts, (b, pin) => {
      const net = n.pinNets.get(`${b}|${pin}`);
      const bus = n.nets.find((x) => x.name === net)?.bus;
      return net && bus ? { net, bus } : undefined;
    }, (m) => catalog.module(m)?.signals.map((s) => s.name) ?? []);
    expect(a.wires.length).toBe((ex.state.parts ?? []).reduce((s, p) => s + Object.keys(p.pins).length, 0));
    const sda = a.wires.find((w) => w.signal === "SDA");
    expect(sda?.bus).toBe("i2c");
    // Starts on the board's header top, ends on the module's pin.
    const part = a.parts.find((p) => p.id === sda?.part);
    expect(sda?.points[0]?.[1]).toBe(8.5);
    expect(sda?.points[sda.points.length - 1]).toEqual(part?.pins["SDA"]);
    expect(a.approximate.every((x) => x.startsWith("esp32-s3-devkitc1|"))).toBe(true);
    // The arch rises over both ends.
    const top = sda?.points[2]?.[1] ?? 0;
    expect(top).toBeGreaterThan(8.5);
  });

  it("follows the simulation: an LED at 1 is lit, a busy bus pulses, and both are in text", () => {
    const ex = EXAMPLES["pi"];
    if (!ex) throw new Error("example");
    const n = buildNetlist(ex.state, catalog, { boardName: (b) => b, partName: (m) => m });
    const a = layoutAssembly(ex.state, facts, (b, pin) => {
      const net = n.pinNets.get(`${b}|${pin}`);
      const bus = n.nets.find((x) => x.name === net)?.bus;
      return net && bus ? { net, bus } : undefined;
    }, (m) => catalog.module(m)?.signals.map((s) => s.name) ?? []);
    const live = new Map([
      ["ANODE", { level: 1 as const }],
      ["SDA", { activity: { text: "0x77 R 0x1F" } }],
    ]);
    const led = (ex.state.parts ?? []).find((p) => p.module === "led");
    if (!led) throw new Error("led");
    const parts = partsLive(ex.state.parts ?? [], catalog.module, new Map([[led.board, new Map([[led.pins["ANODE"] ?? "", { kind: "digital" as const, level: 1 as const }]])]]));
    const s = assemblyLive(a, live, parts);
    expect(s.on.has(led.id)).toBe(true);
    expect([...s.busy].some((k) => k.endsWith(":SDA"))).toBe(true);
    expect(s.lines).toContainEqual({ part: led.id, state: "on", detail: "" });
    expect(s.lines.find((l) => l.state === "busy")?.detail).toBe("0x77 R 0x1F");
    expect(assemblyLive(a, new Map(), new Map()).on.size).toBe(0);
  });

  // Línea T, T0.5 (D4): what a part does comes from its model, not from «some wire is high».
  describe("a motor and a relay on the Uno", () => {
    const parts: Part[] = [
      { id: "m", module: "dc-motor", board: "arduino-uno-r3", pins: { AIN1: "PD4", AIN2: "PD3", PWMA: "PD5", STBY: "PD2" } },
      { id: "r", module: "relay", board: "arduino-uno-r3", pins: { IN: "PD7" } },
      { id: "l", module: "led", board: "arduino-uno-r3", pins: { ANODE: "PB1" } },
    ];
    const state: ProjectState = { boards: ["arduino-uno-r3"], links: [], increments: [], parts };
    const n = buildNetlist(state, catalog, { boardName: (b) => b, partName: (m) => m });
    const a = layoutAssembly(state, facts, (b, pin) => {
      const net = n.pinNets.get(`${b}|${pin}`);
      const bus = n.nets.find((x) => x.name === net)?.bus;
      return net && bus ? { net, bus } : undefined;
    }, (m) => catalog.module(m)?.signals.map((x) => x.name) ?? []);
    const lvl = (level: 0 | 1): PinState => ({ kind: "digital", level });
    const pwm = (duty: number): PinState => ({ kind: "pwm", hz: 490, duty });
    const see = (pins: Record<string, PinState>) => {
      const boards = new Map([["arduino-uno-r3", new Map(Object.entries(pins))]]);
      return assemblyLive(a, liveNets(n, { pins: boards, i2c: new Map(), traffic: new Map(), now: 0 }), partsLive(parts, catalog.module, boards));
    };
    const line = (s: ReturnType<typeof see>, part: string) => s.lines.find((x) => x.part === part);

    it("STBY high alone does not turn it on, nor any pin without a drive", () => {
      const still = see({ PD2: lvl(1) });
      expect(still.on.has("m")).toBe(false);
      expect(line(still, "m")?.state).toBe("off");
      expect(see({ PD2: lvl(1), PD4: lvl(1), PD3: lvl(0), PD5: lvl(0) }).on.has("m")).toBe(false);
      expect(see({ PD2: lvl(0), PD4: lvl(1), PD3: lvl(0), PD5: lvl(1) }).on.has("m")).toBe(false);
    });

    it("turns with the direction and speed of the truth table, a PWM on AIN1 included", () => {
      const s = see({ PD2: lvl(1), PD4: pwm(0.5), PD3: lvl(0), PD5: lvl(1) });
      expect(s.on.has("m")).toBe(true);
      expect(line(s, "m")).toMatchObject({ state: "on", motor: { mode: "cw", speed: 0.5, basis: "in-pwm-coast" } });
    });

    it("the relay and the LED follow theirs, and a part whose pins say nothing has no line", () => {
      const s = see({ PD7: lvl(1), PB1: pwm(0.1) });
      expect([...s.on].sort()).toEqual(["l", "r"]);
      expect(line(s, "m")).toBeUndefined();
      expect(line(see({ PD7: lvl(0), PB1: pwm(0) }), "l")?.state).toBe("off");
    });
  });

  it("finds a point along a wire by length", () => {
    const pts = wirePoints([0, 0, 0], [40, 0, 0]);
    expect(along(pts, 0)).toEqual([0, 0, 0]);
    expect(along(pts, 1)).toEqual([40, 0, 0]);
    const mid = along(pts, 0.5);
    expect(mid[0]).toBeCloseTo(20, 5);
    expect(mid[1]).toBeGreaterThan(8);
  });
});
