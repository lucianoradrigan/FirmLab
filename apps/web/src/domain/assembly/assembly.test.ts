import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import { kitOf } from "@/platform/board-registry";
import { EXAMPLES } from "../codegen/examples";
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
      ["A1_GPIO17", { level: 1 as const }],
      ["A1_SDA", { activity: { text: "0x77 R 0x1F" } }],
    ]);
    const s = assemblyLive(a, live);
    const led = (ex.state.parts ?? []).find((p) => p.module === "led")?.id ?? "";
    expect(s.on.has(led)).toBe(true);
    expect([...s.busy].some((k) => k.endsWith(":SDA"))).toBe(true);
    expect(s.lines).toContainEqual({ part: led, state: "on", detail: "" });
    expect(s.lines.find((l) => l.state === "busy")?.detail).toBe("0x77 R 0x1F");
    expect(assemblyLive(a, new Map()).on.size).toBe(0);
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
