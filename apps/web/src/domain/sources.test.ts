// @vitest-environment node
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "@/domain/codegen/examples";
import type { Part, ProjectState } from "@/domain/integration";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { catalog, MODULES } from "@/platform/module-registry";
import { benchChecks } from "./bench/connect";
import { autoBench } from "./bench/layout";
import { checkWiring, severityOf } from "./project-wiring";
import { buildNetlist } from "./schematic/netlist";

// Línea T, T2c.1 and T2c.2: batteries and the regulator in a project: who feeds whom, in the netlist
// and on the bench, and what the checks say.

const UNO = "arduino-uno-r3";
const part = (id: string, module: string, pins: Record<string, string> = {}, options?: Part["options"]): Part => ({ id, module, board: UNO, pins, ...(options ? { options } : {}) });
const motor = part("m", "dc-motor", { AIN1: "PD7", AIN2: "PB0", PWMA: "PB1", STBY: "PD6" });
const servo = part("s", "servo", { SIGNAL: "PB2" });
const step = part("p", "stepper-28byj48", { IN1: "PD2", IN2: "PD3", IN3: "PD4", IN4: "PD5" });
const pack = (n: number) => part("b", `lipo-${n}s`);
const buck = part("r", "buck-5v");
const project = (...parts: Part[]): ProjectState => ({ boards: [UNO], links: [], notes: {}, checks: {}, parts }) as unknown as ProjectState;
const source = (p: ProjectState) => checkWiring(p, catalog).filter((w) => ["sourceVolts", "sourceAmps", "fuse", "motorDuty", "regulatorAlone"].includes(w.kind));
const net = (p: ProjectState) => {
  const n = buildNetlist(p, catalog, { boardName: (id) => id, partName: (m) => m });
  return (id: string, pin: string) => n.components.find((c) => c.part === id)?.pins.find((x) => x.num === pin)?.net;
};

describe("a battery and what it feeds", () => {
  it("a 6 V motor on a full 3S: the PWM's limit is 47 %, and a fuse", () => {
    const w = source(project(pack(3), motor));
    expect(w).toContainEqual({ kind: "motorDuty", part: "m", rated: 6, max: 12.6, duty: 47 });
    expect(w).toContainEqual({ kind: "fuse", source: "b", amps: 1, fuse: 2 });
    expect(w.some((x) => severityOf(x) === "error")).toBe(false);
  });
  it("a 5 V stepper: 1S is too low, 2S and 3S too high, and with a regulator it is right", () => {
    const why = (...p: Part[]) => source(project(...p)).flatMap((w) => (w.kind === "sourceVolts" ? [`${w.part} ${w.why} ${severityOf(w)}`] : []));
    expect(why(pack(1), step)).toEqual(["p too-low error"]);
    expect(why(pack(2), step)).toEqual(["p too-high error"]);
    expect(why(pack(3), step)).toEqual(["p too-high error"]);
    expect(why(pack(3), buck, step)).toEqual([]);
    expect(why(pack(2), buck, step)).toEqual(["r low-when-empty warn"]);
    expect(why(pack(1), buck, step)).toEqual(["r too-low error"]);
  });
  it("a regulator needs a battery, and gives up to 3 A", () => {
    expect(source(project(buck, servo)).map((w) => w.kind)).toEqual(["regulatorAlone"]);
    const strip = part("w", "ws2812b-strip", { DIN: "PD4" }, { leds: 60 });
    expect(source(project(pack(3), buck, strip))).toContainEqual({ kind: "sourceAmps", source: "r", amps: 3.6, max: 3 });
  });
  it("no example and no holder of AA cells gets one of these warnings", () => {
    for (const [key, ex] of Object.entries(EXAMPLES)) expect(source(ex.state), key).toEqual([]);
    expect(source(project(part("b", "battery-3aa"), step, motor))).toEqual([]);
  });
});

describe("where the supply goes", () => {
  it("in the netlist: battery to the driver and the regulator, regulator to the servo, one ground", () => {
    const at = net(project(pack(3), buck, motor, servo));
    expect(at("m", "VM")).toBe(at("b", "PLUS"));
    expect(at("r", "VIN")).toBe(at("b", "PLUS"));
    expect(at("s", "VCC")).toBe(at("r", "VOUT"));
    expect(at("s", "VCC")).not.toBe(at("b", "PLUS"));
    expect(new Set(["b", "r", "m", "s"].map((id) => at(id, "GND"))).size).toBe(1);
    expect(net(project(pack(3), servo))("s", "VCC")).toMatch(/EXT_5V$/);
  });
  it("on the bench: built by itself, it has no warning; the regulator's output on the board's 5 V has one", () => {
    const state = project(pack(3), buck, motor, servo, step);
    const ctx = benchContext(state, { breadboard: "protoboard-830" })!;
    const bench = autoBench(state, ctx, signalsOf, (m) => MODULES.get(m)?.supply?.min);
    expect(benchChecks(state, bench, ctx, signalsOf)).toEqual([]);
    const rail = ctx.boardPins.find((p) => p.node === "5V")!.id;
    const wrong = { ...bench, wires: [...bench.wires, { ...bench.wires[0]!, id: "x", a: { item: "r", pin: "VOUT" }, b: { board: rail } }] };
    expect(benchChecks(state, wrong, ctx, signalsOf).map((w) => w.kind)).toContain("batteryToBoard");
  });
});

// Línea P, P5: cells with their charger, a USB beside them, and the regulators of a battery node.
describe("cells, chargers and other sources", () => {
  const cell = part("c", "cell-18650");
  const usb = part("u", "usb-c-5v");
  const bus = { SDA: "PC4", SCL: "PC5" };
  const why = (...p: Part[]) => source(project(...p)).flatMap((w) => (w.kind === "sourceVolts" ? [`${w.part} ${w.why} ${severityOf(w)}`] : []));
  const CHIPS: readonly (readonly [string, Record<string, string>, string])[] = [
    ["mcp73831", { STAT: "PD3" }, "cell-18650"],
    ["tp4056", { CHRG: "PD3", STDBY: "PD4" }, "lipo-1s"],
    ["bq24074", { CHG: "PD3", PGOOD: "PD4" }, "dw01a-protection"],
    ["bq25895", bus, "cell-18650"],
    ["bq25887", bus, "lipo-2s"],
    ["bq76920", bus, "lipo-3s"],
    ["max17048", bus, "cell-18650"],
    ["hy2213", {}, "cell-18650"],
  ];

  it("each charger with the cells it is for: right in the netlist and on the bench", () => {
    for (const [module, pins, cells] of CHIPS) {
      const chip = part("x", module, pins);
      const state = project(part("c", cells), usb, chip);
      expect(source(state).filter((w) => severityOf(w) === "error"), module).toEqual([]);
      const at = net(state);
      const leg = module === "max17048" || module === "hy2213" ? "CELL" : "BAT";
      const plus = cells === "dw01a-protection" ? "P+" : "PLUS";
      expect(at("x", leg), module).toBe(at("c", plus));
      expect(at("x", leg), module).not.toBe(at("u", "VBUS"));
      const ctx = benchContext(state, { breadboard: "protoboard-830" })!;
      expect(benchChecks(state, autoBench(state, ctx, signalsOf, (m) => MODULES.get(m)?.supply?.min), ctx, signalsOf), module).toEqual([]);
    }
  });
  it("the wrong number of cells is an error", () => {
    expect(why(pack(2), part("x", "mcp73831", { STAT: "PD3" }))).toEqual(["x too-high error"]);
    expect(why(pack(1), part("x", "bq25887", bus))).toEqual(["x too-low error"]);
    expect(why(pack(3), part("x", "bq25887", bus))).toEqual(["x too-high error"]);
    expect(why(pack(2), part("x", "max17048", bus))).toEqual(["x too-high error"]);
  });
  it("a charger never hangs from a USB or from AA cells", () => {
    for (const other of ["usb-c-5v", "bq51013b", "battery-3aa"]) {
      const at = net(project(part("c", other), part("x", "tp4056", { CHRG: "PD3", STDBY: "PD4" })));
      expect(at("x", "BAT"), other).not.toBe(at("c", other === "usb-c-5v" ? "VBUS" : other === "bq51013b" ? "OUT" : "PLUS"));
    }
  });
  it("one cell: the boost feeds the servo; a 3.3 V regulator feeds nothing by itself, and says when the cell is low", () => {
    const at = net(project(cell, part("r", "tps61023"), servo));
    expect([at("r", "VIN"), at("s", "VCC")]).toEqual([at("c", "PLUS"), at("r", "VOUT")]);
    expect(why(cell, part("r", "tps61023"), servo)).toEqual([]);
    expect(why(cell, part("r", "ap2112k"))).toEqual(["r low-when-empty warn"]);
    expect(why(cell, part("r", "tps63020"))).toEqual([]);
    expect(net(project(cell, part("r", "ap2112k"), servo))("s", "VCC")).not.toBe(net(project(cell, part("r", "ap2112k"), servo))("r", "VOUT"));
    expect(source(project(part("r", "ap2112k"))).map((w) => w.kind)).toEqual(["regulatorAlone"]);
  });
});
