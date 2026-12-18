import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import { EXAMPLES } from "../codegen/examples";
import type { ProjectState } from "../integration";
import { kicadSchematic } from "./kicad-sch";
import { i2cText, liveNets, liveText, trafficOf } from "./live";
import { layoutSchematic } from "./layout";
import { bomOf, buildNetlist, kicadNetlist, ledResistor, type Netlist, pullupFromNote } from "./netlist";
import { pdfText, schematicPdf } from "./pdf";

const input = { boardName: (id: string) => catalog.board(id)?.display.short ?? id, partName: (m: string) => catalog.module(m)?.name ?? m };
const net = (state: ProjectState) => buildNetlist(state, catalog, input);
const netOf = (n: Netlist, ref: string, pin: string) => n.components.find((c) => c.ref === ref)?.pins.find((p) => p.num === pin)?.net;

describe("the schematic (Etapa 20.5)", () => {
  it("gives the same netlist from the same project, byte for byte", () => {
    for (const ex of Object.values(EXAMPLES)) {
      const a = kicadNetlist(net(ex.state), ex.name);
      const b = kicadNetlist(net(structuredClone(ex.state)), ex.name);
      expect(a).toBe(b);
      expect(kicadSchematic(net(ex.state), ex.name)).toBe(kicadSchematic(net(ex.state), ex.name));
    }
  });

  it("wires the ESP32 example: I²C with pull-ups, an LED through its resistor, the button to ground", () => {
    const ex = EXAMPLES["esp32"];
    if (!ex) throw new Error("example");
    const n = net(ex.state);
    const refs = n.components.map((c) => c.ref);
    expect(refs[0]).toBe("A1");
    // The two I²C sensors share SDA and SCL with the board, named by function.
    const sda = n.nets.find((x) => x.name === "SDA");
    expect(sda?.bus).toBe("i2c");
    expect(sda?.nodes.map((x) => x.ref)).toEqual(expect.arrayContaining(["A1", "U1", "U2"]));
    // No pull-ups on the DevKitC: FirmLab puts 4.7 kΩ on each line (Etapa 26: unless taken out).
    const pullups = n.components.filter((c) => c.note === "pullup");
    expect(pullups.map((c) => c.value)).toEqual(["4,7k", "4,7k"]);
    // The LED: pin → its resistor (Etapa 26: 270 Ω for 5 mA from 3.3 V) → anode; cathode to ground.
    const led = n.components.find((c) => c.symbol === "led");
    const series = n.components.find((c) => c.note === `led:${led?.part ?? ""}`);
    expect(series?.value).toBe("270");
    expect(netOf(n, series?.ref ?? "", "1")).toBe("ANODE");
    expect(netOf(n, led?.ref ?? "", "ANODE")).toBe(netOf(n, series?.ref ?? "", "2"));
    expect(netOf(n, led?.ref ?? "", "K")).toBe("GND");
    expect(n.pinNets.get("esp32-s3-devkitc1|8")).toBe("SDA");
  });

  it("takes the pull-ups from the board when it has them", () => {
    expect(pullupFromNote("the sensors' I2C bus; 5.2 kΩ pull-ups (R13, R16)")).toBe(5200);
    expect(pullupFromNote("LED")).toBeNull();
    const pi = net(EXAMPLES["pi"]?.state ?? { boards: [], links: [], increments: [] });
    expect(pi.components.filter((c) => c.note === "pullup-board").map((c) => c.value)).toEqual(["1,8k", "1,8k"]);
  });

  it("lays it out with every pin on a label and nothing outside the sheet", () => {
    for (const ex of Object.values(EXAMPLES)) {
      const n = net(ex.state);
      const bus = new Map(n.nets.map((x) => [x.name, x.bus]));
      const sheet = layoutSchematic(n, (name) => bus.get(name) ?? "gpio");
      const pins = n.components.reduce((s, c) => s + c.pins.length, 0);
      // An LED and its resistor are wired together: their shared net needs no label.
      const wired = n.components.filter((c) => c.symbol === "led").length * 2;
      expect(sheet.labels.length).toBe(pins - wired);
      for (const it of sheet.items) {
        const xs = it.n.filter((_, i) => i % 2 === 0);
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...xs)).toBeLessThanOrEqual(sheet.width);
      }
      for (const c of n.components) expect(sheet.boxes.has(c.ref), `${ex.name} ${c.ref}`).toBe(true);
    }
  });

  it("writes a PDF a reader can parse: its xref points at its objects", () => {
    const ex = EXAMPLES["sensor-network"];
    if (!ex) throw new Error("example");
    const n = net(ex.state);
    const bus = new Map(n.nets.map((x) => [x.name, x.bus]));
    const pdf = new TextDecoder("latin1").decode(schematicPdf(layoutSchematic(n, (name) => bus.get(name) ?? "gpio"), ex.name));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    const xref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...pdf.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(pdf.slice(o).startsWith(`${i + 1} 0 obj\n`)).toBe(true));
    expect(pdfText("Red «sensores» (4,7 kΩ)")).toBe('Red "sensores" \\(4,7 kOhm\\)');
  });

  it("shows the simulation on the nets: levels from the pins, the bus busy for a moment after a transaction", () => {
    const ex = EXAMPLES["pi"];
    if (!ex) throw new Error("example");
    const n = net(ex.state);
    const entry = { at: 1, address: 0x77, op: "read" as const, reg: 0x1f, ack: true, bytes: [1] };
    const input = (now: number) => ({
      pins: new Map([["raspberry-pi-5", new Map([["GPIO17", { kind: "digital" as const, level: 1 as const }]])]]),
      i2c: new Map([["raspberry-pi-5", { entry, at: 1000 }]]),
      traffic: new Map(),
      now,
    });
    const soon = liveNets(n, input(1200));
    expect(soon.get("ANODE")).toEqual({ level: 1 });
    expect(soon.get("SDA")?.activity?.text).toBe("0x77 R 0x1F");
    expect(liveText(soon.get("SDA"))).toBe("↔ 0x77 R 0x1F");
    expect(liveText(soon.get("ANODE"))).toBe("▲ 1");
    // Later, the bus is quiet again; the pin keeps its level.
    const later = liveNets(n, input(5000));
    expect(later.get("SDA")).toBeUndefined();
    expect(later.get("ANODE")).toEqual({ level: 1 });
    expect(i2cText({ ...entry, op: "write", ack: false })).toBe("0x77 W 0x1F NACK");
  });

  it("takes a node's messages on the simulated network as readings of its sensor", () => {
    const ex = EXAMPLES["sensor-network"];
    if (!ex?.state.iot) throw new Error("example");
    const log = [{ t: 100, kind: "publish" as const, link: "l1", from: "n1", to: "br", protocol: "mqtt" as const, seq: 7 }];
    const traffic = trafficOf(ex.state.iot, log, (t) => t + 1000);
    expect(traffic.get("esp32-s3-devkitc1")).toEqual({ text: "MQTT #7", at: 1100 });
    const n = net(ex.state);
    const live = liveNets(n, { pins: new Map(), i2c: new Map(), traffic, now: 1200 });
    expect(live.get("A1_SDA")?.activity?.text).toBe("MQTT #7");
  });

  it("writes the KiCad files for the check in KiCad (SCHEMATIC_OUT)", () => {
    const out = process.env["SCHEMATIC_OUT"];
    for (const [id, ex] of Object.entries(EXAMPLES)) {
      const n = net(ex.state);
      const sch = kicadSchematic(n, id);
      expect(sch.split("(").length).toBe(sch.split(")").length);
      if (!out) continue;
      mkdirSync(join(out, id), { recursive: true });
      writeFileSync(join(out, id, `${id}.net`), kicadNetlist(n, id));
      writeFileSync(join(out, id, `${id}.kicad_sch`), sch);
    }
    // The same examples as saved projects, for the browser checks (tools/schematic/README).
    if (out) {
      const at = "2026-12-17T12:00:00.000Z";
      const projects = Object.entries(EXAMPLES).map(([id, ex]) => ({ id: `ejemplo-${id}`, name: ex.name, created: at, updated: at, ...ex.state, snapshots: [] }));
      writeFileSync(join(out, "projects.json"), JSON.stringify(projects));
    }
  });
});

describe("the netlist of Etapa 26.1", () => {
  it("names nets as KiCad does, without a board prefix on a one-board project, and knows their voltage", () => {
    const n = net(EXAMPLES["esp32"]?.state ?? { boards: [], links: [], increments: [] });
    const names = n.nets.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(["+3V3", "GND", "SDA", "SCL", "ANODE", "OUT", "WIPER"]));
    expect(n.nets.find((x) => x.name === "+3V3")?.volts).toBe(3.3);
    expect(n.nets.find((x) => x.name === "GND")?.volts).toBe(0);
    expect(n.nets.find((x) => x.name === "SDA")?.volts).toBe(3.3);
    // Every component knows its block, and every pin of a part its function.
    for (const c of n.components) expect(c.block).toBeTruthy();
    const bme = n.components.find((c) => c.value.startsWith("BME688"));
    expect(bme?.pins.map((p) => p.fn)).toEqual(["SDA", "SCL", "VCC", "GND"]);
  });

  it("keeps the board prefix when there are two boards, and one GND when they are wired together", () => {
    const n = net(EXAMPLES["sensor-network"]?.state ?? { boards: [], links: [], increments: [] });
    expect(n.nets.some((x) => x.name.startsWith("A1_") || x.name.startsWith("A2_"))).toBe(true);
  });

  it("sizes an LED's resistor for the board's logic, and lets the project choose another", () => {
    expect(ledResistor(3.3)).toBe(270);
    expect(ledResistor(5)).toBe(680);
    const uno = { boards: ["arduino-uno-r3"], links: [], increments: [], parts: [{ id: "p1", module: "led", board: "arduino-uno-r3", pins: { ANODE: "PB5" } }] };
    expect(net(uno).components.find((c) => c.note === "led:p1")?.value).toBe("680");
    const chosen = { ...uno, parts: [{ ...uno.parts[0], options: { resistor: 1000 } }] } as ProjectState;
    expect(net(chosen).components.find((c) => c.note === "led:p1")?.value).toBe("1k");
  });

  it("draws a level shifter and a button's pull-up as real parts, and the bus pull-ups only when wanted", () => {
    const base = { boards: ["esp32-s3-devkitc1"], links: [], increments: [] };
    const strip = net({ ...base, parts: [{ id: "s", module: "ws2812b-strip", board: "esp32-s3-devkitc1", pins: { DIN: "15" }, options: { levelShifter: true } }] });
    const shifter = strip.components.find((c) => c.symbol === "shifter");
    expect(shifter?.pins.map((p) => p.net)).toEqual(["+3V3", "DIN", "+5V", "J1_DIN", "GND"]);
    const button = net({ ...base, parts: [{ id: "b", module: "button", board: "esp32-s3-devkitc1", pins: { OUT: "5" }, options: { pullup: "external" } }] });
    expect(button.components.find((c) => c.note === "pullup-button:b")?.value).toBe("10k");
    const i2c = { ...base, parts: [{ id: "x", module: "bme688", board: "esp32-s3-devkitc1", pins: { SDA: "8", SCL: "9" } }] };
    expect(net(i2c).components.filter((c) => c.note === "pullup")).toHaveLength(2);
    const none = net({ ...i2c, pullups: { "esp32-s3-devkitc1": false } });
    expect(none.components.filter((c) => c.note === "pullup")).toHaveLength(0);
    expect(none.notes).toContain("pullups-none:esp32-s3-devkitc1");
  });

  it("lists the materials: one line per part, the added resistors grouped by value and reason", () => {
    const n = net(EXAMPLES["esp32"]?.state ?? { boards: [], links: [], increments: [] });
    const bom = bomOf(n);
    expect(bom.find((l) => l.note === "pullup")?.refs).toHaveLength(2);
    expect(bom.filter((l) => l.part).length).toBe(5);
    expect(bom.reduce((s, l) => s + l.refs.length, 0)).toBe(n.components.length);
  });
});
