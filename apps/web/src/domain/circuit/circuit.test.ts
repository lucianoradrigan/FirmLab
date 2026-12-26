import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CircuitSchema, type CircuitPack } from "@firmlab/pack-schema/circuit";
import { describe, expect, it } from "vitest";
import { chipOf, circuitIds, loadCircuit } from "@/platform/circuit-registry";
import { MODULES } from "@/platform/module-registry";
import { kicadSchematic } from "../schematic/kicad-sch";
import { layoutCircuit } from "../schematic/layout";
import { kicadNetlist } from "../schematic/netlist";
import { drawingNets, sheetQuality } from "../schematic/quality";
import { bomCsv, circuitBom, circuitNetlist } from "./circuit";
import { amount, bootOf, CHOICES, type ChoiceId, type Design, EMPTY, minimalCircuit, padNotes, parseDesign, RECOMMENDED, review, SOURCES, STEPS } from "./minimal";

const SENSORS = ["bme688", "bmi270"].map((id) => MODULES.get(id)!);
const TITLE = { title: "t", date: "2026-01-01", rev: "1" };

/** Every circuit there is: the packs, and what the minimum-circuit page builds. */
async function circuits(): Promise<CircuitPack[]> {
  return [...(await Promise.all(circuitIds.map(loadCircuit))), minimalCircuit(RECOMMENDED), minimalCircuit(RECOMMENDED, SENSORS), { ...minimalCircuit(EMPTY), id: "wroom-empty" }];
}

describe("circuits as data (Línea P, P4)", () => {
  it("each one is valid, draws all its parts once, and names no net with a single pin", async () => {
    for (const c of await circuits()) {
      expect(() => CircuitSchema.parse(c), c.id).not.toThrow();
      const { netlist, groups } = circuitNetlist(c, chipOf, "es");
      const sheet = layoutCircuit(netlist, groups, { title: TITLE });
      const drawn = sheet.drawing.symbols.filter((s) => !s.def.power).map((s) => s.ref);
      expect([...drawn].sort(), c.id).toEqual(netlist.components.map((x) => x.ref).sort());
      if (c.id !== "wroom-empty") for (const n of netlist.nets) expect(n.nodes.length, `${c.id}: ${n.name}`).toBeGreaterThan(1);
      // The drawing's wires and names make the same nets, no block is on another and no text is covered.
      const key = (nets: readonly (readonly string[])[]) => nets.filter((x) => x.length > 1).map((x) => [...x].sort().join(" ")).sort();
      expect(key(drawingNets(sheet)), c.id).toEqual(key(netlist.nets.map((x) => x.nodes.map((q) => `${q.ref}.${q.pin}`))));
      expect(sheetQuality(sheet), c.id).toMatchObject({ overlaps: [], coveredTexts: [] });
      // Everything on KiCad's 1.27 mm grid, or its wires do not join.
      for (const s of sheet.drawing.symbols) for (const p of s.def.pins) expect([(s.x + p.x) % 10, (s.y + p.y) % 10].every((v) => Math.abs(v) === 0), `${c.id} ${s.ref} ${p.num}`).toBe(true);
    }
  });

  it("writes its KiCad file, the same one each time, and a parts list with every reference", async () => {
    const out = process.env["SCHEMATIC_OUT"];
    for (const c of await circuits()) {
      const { netlist, groups } = circuitNetlist(c, chipOf, "en");
      const file = kicadSchematic(layoutCircuit(netlist, groups, { title: TITLE }).drawing, c.id);
      expect(kicadSchematic(layoutCircuit(netlist, groups, { title: TITLE }).drawing, c.id)).toBe(file);
      const bom = circuitBom(c, chipOf);
      expect(bom.flatMap((l) => l.refs).length).toBe(netlist.components.length);
      expect(bomCsv(bom).trim().split("\n")).toHaveLength(bom.length + 1);
      if (out) {
        mkdirSync(join(out, `circuit-${c.id}`), { recursive: true });
        writeFileSync(join(out, `circuit-${c.id}`, `circuit-${c.id}.kicad_sch`), file);
        writeFileSync(join(out, `circuit-${c.id}`, `circuit-${c.id}.net`), kicadNetlist(netlist, c.id));
      }
    }
  });
});

const ids = (d: Partial<Design>) => review({ ...RECOMMENDED, ...d }).map((f) => f.id);

describe("the minimum circuit (P4.3)", () => {
  it("what Espressif recommends has nothing to say, and it starts from the flash", () => {
    expect(review(RECOMMENDED)).toEqual([]);
    expect(bootOf(RECOMMENDED).starts[0]?.mode).toBe("spi");
    expect(bootOf(RECOMMENDED, "boot").starts[0]?.mode).toBe("download");
    expect(bootOf(RECOMMENDED, "bootReset").starts.map((s) => s.mode)).toEqual(["spi", "download"]);
  });

  it("the module alone breaks a rule in every step", () => {
    const found = review(EMPTY);
    expect(new Set(found.map((f) => f.step))).toEqual(new Set(STEPS.map((s) => s.id)));
    expect(found.filter((f) => f.level === "error").map((f) => f.id)).toEqual(expect.arrayContaining(["noSupply", "noBulk", "noNear", "enFloating", "noCc", "usbOpen", "antenna"]));
  });

  it("names each mistake, and only it", () => {
    expect(ids({ regulator: "mcp1700" })).toEqual(["weakSupply"]);
    expect(ids({ bulk: "1u" })).toEqual(["noBulk"]);
    expect(ids({ near: "none" })).toEqual(["noNear"]);
    expect(ids({ enR: "none" })).toEqual(["enFloating"]);
    expect(ids({ enC: "none" })).toEqual(["enBeforeRails"]);
    expect(ids({ rise: "50" })).toEqual(["slowRails"]);
    expect(ids({ enC: "10u" })).toEqual(["enUnusual"]);
    expect(ids({ io0R: "none" })).toEqual(["io0Weak"]);
    expect(ids({ io0C: "10u" })).toEqual(["io0Capacitor"]);
    expect(ids({ io46: "low" })).toEqual([]);
    expect(ids({ io46: "high" })).toEqual(["io46High"]);
    expect(ids({ io45: "high", variant: "quad" })).toEqual(["io45High"]);
    expect(ids({ io45: "high" })).toEqual(["io45NoEffect"]);
    expect(ids({ cc: "one" })).toEqual(["oneCc"]);
    expect(ids({ usbPins: "crossed" })).toEqual(["usbCrossed"]);
    expect(ids({ usbR: "33" })).toEqual([]);
    expect(ids({ usbR: "0" })).toEqual(["usbNoSeries"]);
    expect(ids({ txR: "none" })).toEqual(["noTxR"]);
    expect(ids({ antenna: "inside" })).toEqual(["antenna"]);
  });

  it("the pins to avoid depend on the variant", () => {
    expect(ids({ i2c: "36-37" })).toEqual(["psramPins"]);
    expect(ids({ i2c: "36-37", variant: "quad" })).toEqual([]);
    expect(ids({ i2c: "47-48" })).toEqual([]);
    expect(ids({ i2c: "47-48", variant: "octal18" })).toEqual(["pins18"]);
    expect(padNotes("quad").has("36")).toBe(false);
    expect(padNotes("octal").get("36")).toBe("psram");
    expect(padNotes("octal18").get("48")).toBe("volts18");
  });

  it("every choice settles something, and every finding points to a choice and a source", () => {
    const seen = new Set<ChoiceId>();
    for (const [id, options] of Object.entries(CHOICES))
      for (const value of options)
        for (const f of review({ ...RECOMMENDED, [id]: value } as Design)) {
          expect(SOURCES[f.source].url).toMatch(/^https:/);
          for (const fix of f.fix) seen.add(fix);
        }
    for (const s of STEPS) for (const c of s.choices) expect(seen.has(c), c).toBe(true);
  });

  it("reads a design from a link, and leaves out what it does not know", () => {
    expect(parseDesign({ enR: "10k", enC: "7u", other: "x" })).toEqual({ ...EMPTY, enR: "10k" });
    expect([amount("100n"), amount("10k"), amount("22"), amount("none")]).toEqual([1e-7, 10000, 22, null]);
  });

  it("the whole node has the two sensors as chips, on the bus, each with its own capacitors", () => {
    const { netlist } = circuitNetlist(minimalCircuit(RECOMMENDED, SENSORS), chipOf, "en");
    expect(netlist.nets.find((n) => n.name === "SDA")?.nodes).toHaveLength(4);
    expect(netlist.components.filter((c) => c.value === "100n").length).toBeGreaterThanOrEqual(5);
    for (const v of ["BME688", "BMI270", "ESP32-S3-WROOM-1", "AP2112K-3.3"]) expect(netlist.components.some((c) => c.value === v), v).toBe(true);
  });
});
