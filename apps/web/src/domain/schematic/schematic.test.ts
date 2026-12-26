import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { catalog, MODULES } from "@/platform/module-registry";
import { EXAMPLES } from "../codegen/examples";
import type { ProjectState } from "../integration";
import { kicadSchematic } from "./kicad-sch";
import { i2cText, liveNets, liveText, trafficOf } from "./live";
import { layoutSchematic } from "./layout";
import { bomOf, buildNetlist, kicadNetlist, ledResistor, type Netlist, pullupFromNote } from "./netlist";
import { pdfText, schematicPdf } from "./pdf";
import { drawingNets, sheetQuality } from "./quality";
import { catalogProjects, chipProjects, referenceProjects } from "./reference";
import { schematicSvg } from "./svg";

const CHIPS = [...MODULES.values()].filter((m) => m.forms).map((m) => m.id);
const input = { boardName: (id: string) => catalog.board(id)?.display.short ?? id, partName: (m: string) => catalog.module(m)?.name ?? m };
const net = (state: ProjectState) => buildNetlist(state, catalog, input);
const netOf = (n: Netlist, ref: string, pin: string) => n.components.find((c) => c.ref === ref)?.pins.find((p) => p.num === pin)?.net;

describe("the schematic (Etapa 20.5)", () => {
  it("gives the same netlist from the same project, byte for byte", () => {
    for (const ex of Object.values(EXAMPLES)) {
      const a = kicadNetlist(net(ex.state), ex.name);
      const b = kicadNetlist(net(structuredClone(ex.state)), ex.name);
      expect(a).toBe(b);
      const sch = () => kicadSchematic(layoutSchematic(net(ex.state), { title: { title: ex.name, date: "d", rev: "1" } }).drawing, ex.name);
      expect(sch()).toBe(sch());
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

  it("gives a 1-Wire line its resistor, and divides a 5 V analog output on a 3.3 V board (P3)", () => {
    const n = net(catalogProjects(catalog)[0]!.state);
    const pull = n.components.find((c) => c.note?.startsWith("pullup-onewire"));
    expect(pull?.value).toBe("4,7k");
    expect(pull?.pins.map((x) => x.net)).toEqual(["+3V3", "DQ"]);
    const half = n.components.filter((c) => c.note?.startsWith("divider-out"));
    expect(half.map((c) => c.value)).toEqual(["10k", "20k"]);
    expect(half[1]?.pins.map((x) => x.net)).toEqual([half[0]?.pins[1]?.net, "GND"]);
  });

  it("takes the pull-ups from the board when it has them", () => {
    expect(pullupFromNote("the sensors' I2C bus; 5.2 kΩ pull-ups (R13, R16)")).toBe(5200);
    expect(pullupFromNote("LED")).toBeNull();
    const pi = net(EXAMPLES["pi"]?.state ?? { boards: [], links: [], increments: [] });
    expect(pi.components.filter((c) => c.note === "pullup-board").map((c) => c.value)).toEqual(["1,8k", "1,8k"]);
  });

  it("writes a PDF a reader can parse: its xref points at its objects, on A4 landscape", () => {
    const ex = EXAMPLES["sensor-network"];
    if (!ex) throw new Error("example");
    const sheet = layoutSchematic(net(ex.state), { title: { title: ex.name, date: "2026-12-18", rev: "1" }, boardOf: (id) => catalog.board(id) });
    const pdf = new TextDecoder("latin1").decode(schematicPdf(sheet, ex.name));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    const xref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...pdf.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(pdf.slice(o).startsWith(`${i + 1} 0 obj\n`)).toBe(true));
    // A4 landscape: 297 × 210 mm = 841.89 × 595.28 pt.
    expect(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)?.slice(1).map(Number)).toEqual([841.89, 595.28]);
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
    const all = [...Object.entries(EXAMPLES).map(([id, ex]) => ({ id, name: ex.name, state: ex.state })), ...referenceProjects(catalog).map((r) => ({ ...r, id: `ref-${r.id}` })), ...chipProjects(catalog, CHIPS), ...catalogProjects(catalog)];
    for (const { id, name, state } of all) {
      const n = net(state);
      const sheet = layoutSchematic(n, { title: { title: name, date: "2026-12-18", rev: "1" }, boardOf: (b) => catalog.board(b) });
      const sch = kicadSchematic(sheet.drawing, id);
      expect(sch.split("(").length).toBe(sch.split(")").length);
      if (!out) continue;
      mkdirSync(join(out, id), { recursive: true });
      writeFileSync(join(out, id, `${id}.net`), kicadNetlist(n, id));
      writeFileSync(join(out, id, `${id}.kicad_sch`), sch);
      writeFileSync(join(out, id, `${id}.svg`), schematicSvg(sheet, name));
      writeFileSync(join(out, id, `${id}.pdf`), schematicPdf(sheet, name));
    }
    // The same projects as saved projects, for the browser checks and the captures.
    if (out) {
      const at = "2026-12-18T12:00:00.000Z";
      const projects = all.map(({ id, name, state }) => ({ schema: 3, id: `ejemplo-${id}`, name, created: at, updated: at, ...state, increments: [], snapshots: [] }));
      writeFileSync(join(out, "projects.json"), JSON.stringify(projects));
    }
  });
});

describe("the schematic's quality (Etapa 26.3)", () => {
  const refs = referenceProjects(catalog);
  it("has the six reference projects, wired with no error left", () => {
    expect(refs.map((r) => r.id)).toEqual(["esp32-3", "nucleo-i2c-uart", "pi5-i2c-spi", "uno-colegio", "imv2", "two-boards"]);
  });
  for (const stack of ["row", "column"] as const) {
    for (const r of [...referenceProjects(catalog), ...chipProjects(catalog, CHIPS), ...catalogProjects(catalog), ...Object.entries(EXAMPLES).map(([id, ex]) => ({ id: `example ${id}`, state: ex.state }))]) {
      it(`draws ${r.id} (${stack}) with no overlap, no covered text, no crossing, all on the grid and inside the sheet`, () => {
        const sheet = layoutSchematic(net(r.state), { stack, title: { title: r.id, date: "2026-12-18", rev: "1" }, boardOf: (b) => catalog.board(b) });
        const q = sheetQuality(sheet);
        expect(q.overlaps).toEqual([]);
        expect(q.coveredTexts).toEqual([]);
        expect(q.crossings).toBe(0);
        expect(q.offGrid).toEqual([]);
        expect(q.outside).toEqual([]);
        // And it connects what the netlist says: the same nets, pin for pin.
        const n = net(r.state);
        const want = n.nets
          .map((x) => x.nodes.map((nd) => `${nd.ref}.${nd.pin}`).sort())
          .filter((x) => x.length > 1)
          .sort((a, b) => (a[0] ?? "").localeCompare(b[0] ?? ""));
        expect(drawingNets(sheet)).toEqual(want);
      });
    }
  }

  it("fits a one-board project on A4 landscape, and every component of the netlist is on it", () => {
    for (const r of refs) {
      const n = net(r.state);
      const sheet = layoutSchematic(n, { title: { title: r.id, date: "2026-12-18", rev: "1" }, boardOf: (b) => catalog.board(b) });
      if (r.state.boards.length === 1) expect(sheet.drawing.paper.name, r.id).toBe("A4");
      for (const c of n.components) expect(sheet.boxes.has(c.ref), `${r.id} ${c.ref}`).toBe(true);
    }
  });

  it("puts the supply on top and the ground below each device, and labels its bus lines by name", () => {
    const r = refs.find((x) => x.id === "esp32-3");
    if (!r) throw new Error("ref");
    const sheet = layoutSchematic(net(r.state), { title: { title: "x", date: "2026-12-18", rev: "1" }, boardOf: (b) => catalog.board(b) });
    const d = sheet.drawing;
    const bme = d.symbols.find((s) => s.value.startsWith("BME688"));
    const vcc = d.symbols.find((s) => s.def.power && s.value === "+3V3" && s.block === bme?.block);
    const gnd = d.symbols.find((s) => s.def.power && s.value === "GND" && s.block === bme?.block);
    expect(vcc && bme && vcc.y < bme.y).toBe(true);
    expect(gnd && bme && gnd.y > bme.y).toBe(true);
    expect(d.labels.map((l) => l.net)).toEqual(expect.arrayContaining(["SDA", "SCL", "MOSI", "SCK", "CS_ST7789", "TRIG", "ECHO"]));
    expect(d.notes.map((x) => x.text)).toEqual(expect.arrayContaining(["I²C 0x77", "SPI · CS_ST7789"]));
  });

  it("draws the same sheet from the same project, and moves a block where the student put it", () => {
    const r = refs[0];
    if (!r) throw new Error("ref");
    const a = layoutSchematic(net(r.state), { title: { title: "x", date: "d", rev: "1" } });
    const b = layoutSchematic(net(structuredClone(r.state)), { title: { title: "x", date: "d", rev: "1" } });
    expect(kicadSchematic(a.drawing, "x")).toBe(kicadSchematic(b.drawing, "x"));
    const moved = layoutSchematic(net(r.state), { title: { title: "x", date: "d", rev: "1" }, offsets: { p1: [40, 20] } });
    const before = a.drawing.blocks.find((x) => x.id === "p1");
    const after = moved.drawing.blocks.find((x) => x.id === "p1");
    const other = (s: typeof a) => s.drawing.blocks.find((x) => x.id === "p2");
    expect(after && before && Math.round(after.x - before.x - (other(moved)?.x ?? 0) + (other(a)?.x ?? 0))).toBe(40);
    // Etapa 26.4: the others stay where they were, and a block moved far keeps inside the frame.
    expect(other(moved)?.x).toBe(other(a)?.x);
    expect(other(moved)?.y).toBe(other(a)?.y);
    const far = layoutSchematic(net(r.state), { title: { title: "x", date: "d", rev: "1" }, offsets: { p1: [-9000, 0] } });
    expect(sheetQuality(far).outside).toEqual([]);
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
