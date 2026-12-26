// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LAB_ASSEMBLY_IDS, labAssembly } from "@/content/lab-assemblies";
import { migrateProject, parseProject, type ProjectState } from "@/domain/integration";
import { buildNetlist } from "@/domain/schematic/netlist";
import { CATALOG_PROJECTS } from "@/domain/schematic/reference";
import { connectPart } from "../connections/autowire";
import { benchContext, footprintOfModel, gridOf, MODELS, signalsOf, standIn } from "@/platform/bench-registry";
import { catalog, MODULES } from "@/platform/module-registry";
import { checkContract, parseGlb, PITCH_M } from "./contract";
import { applyBench, type BenchCtx, benchChecks, benchGraph, benchPins } from "./connect";
import { legSpots } from "./geometry";
import { autoBench, syncBench } from "./layout";
import { type Bench, BenchSchema } from "./model";
import { legsOf, OWN_PINS, supplyPins } from "./pins";

const NAMES = { boardName: (b: string) => b, partName: (m: string) => m };
const MODELS_DIR = new URL("../../../../../packs/bench/models/", import.meta.url).pathname;
const supplyMin = (m: string) => MODULES.get(m)?.supply?.min;
const ctxOf = (s: ProjectState, b: Pick<Bench, "breadboard"> = { breadboard: "protoboard-830" }) => benchContext(s, b)!;
const auto = (s: ProjectState) => autoBench(s, ctxOf(s), signalsOf, supplyMin);
const norm = (p: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, /^\d+$/.test(v) ? `GPIO${v}` : v]));
/** Labs whose one board lists its header pins (the bench needs them). */
const BENCHABLE = LAB_ASSEMBLY_IDS.filter((id) => {
  const s = labAssembly(id)!;
  return benchContext(s, { breadboard: "protoboard-830" }) !== null;
});

describe("the breadboards' grids", () => {
  it("830 and 400 points, every hole in one group", () => {
    for (const [id, n, cols] of [["protoboard-830", 830, 63], ["protoboard-400", 400, 30]] as const) {
      const g = gridOf(id);
      expect(g.holes.size).toBe(n);
      expect(g.groups.size).toBe(cols * 2 + 4);
      expect([...g.groups.values()].flat().length).toBe(n);
      // a–e of a column are joined, e and f are not (the channel)
      expect(g.group.get("a10")).toBe(g.group.get("e10"));
      expect(g.group.get("e10")).not.toBe(g.group.get("f10"));
    }
  });
});

describe("the parts' models keep the contract", () => {
  it("the pins the bench expects are the netlist's own", () => {
    // netlist.ts adds these supply pins: a one-part project shows them on the part's symbol
    for (const module of ["led", "button", "potentiometer", "ldr", "servo", "hc-sr04", "buzzer-passive", "keypad-4x4", "limit-switch"]) {
      const sig = signalsOf(module);
      const state: ProjectState = { boards: ["arduino-uno-r3"], links: [], increments: [], parts: [{ id: "p", module, board: "arduino-uno-r3", pins: Object.fromEntries(sig.map((s, i) => [s, `PD${i + 2}`])) }] };
      const comp = buildNetlist(state, catalog, NAMES).components.find((c) => c.part === "p")!;
      expect(comp.pins.map((p) => p.name).filter((n) => !sig.includes(n)).sort(), module).toEqual([...supplyPins(module)].sort());
    }
  });

  it("every installed model passes the contract", () => {
    const files = readdirSync(MODELS_DIR).filter((f) => f.endsWith(".glb"));
    expect(files.length).toBeGreaterThanOrEqual(20);
    for (const f of files) {
      const name = f.replace(/\.glb$/, "");
      const facts = MODELS.get(name)!;
      const rules = facts.module ? legsOf(facts.module, signalsOf(facts.module)) : { required: [...(OWN_PINS[name] ?? OWN_PINS[facts.base])!.required], allowed: [] };
      const big = name === "protoboard-830" ? [20000, 800, 1024] : name === "protoboard-400" ? [10000, 500, 1024] : [5000, 300, 512];
      const errors = checkContract(parseGlb(new Uint8Array(readFileSync(MODELS_DIR + f))), { ...rules, breadboard: facts.breadboard, maxTriangles: big[0]!, maxKb: big[1]!, maxTexture: big[2]! });
      expect(errors, name).toEqual([]);
    }
  });

  it("every stand-in has the part's legs on the 2.54 mm grid", () => {
    for (const module of MODULES.keys()) {
      const fp = standIn(module);
      expect(fp.pins.map((p) => p.name).sort(), module).toEqual([...legsOf(module, signalsOf(module)).required].sort());
      const x0 = fp.pins[0]!.at[0];
      for (const p of fp.pins) {
        expect(Math.abs(((p.at[0] - x0) / 1000 / PITCH_M) % 1) < 1e-6 || Math.abs(((p.at[0] - x0) / 1000 / PITCH_M) % 1) > 1 - 1e-6).toBe(true);
        expect(p.at[1]).toBeLessThan(0);
      }
    }
  });
});

describe("the project keeps its bench (schema 4)", () => {
  it("a schema-3 project reads and migrates without changes", () => {
    const raw = { schema: 3, id: "x", name: "n", created: "2026-01-01", updated: "2026-01-01", boards: ["arduino-uno-r3"], links: [], increments: [], snapshots: [], parts: [{ id: "led", module: "led", board: "arduino-uno-r3", pins: { ANODE: "PB5" } }] };
    const p = parseProject(raw)!;
    const m = migrateProject(p);
    expect(m.schema).toBe(4);
    expect(m.parts).toEqual(p.parts);
    expect(m.bench).toBeUndefined();
  });
  it("a bench survives the round trip", () => {
    const s = labAssembly("COL-02")!;
    const bench = auto(s);
    expect(BenchSchema.safeParse(JSON.parse(JSON.stringify(bench))).success).toBe(true);
    const p = parseProject({ schema: 4, id: "x", name: "n", created: "c", updated: "u", snapshots: [], ...s, bench })!;
    expect(p.bench).toEqual(bench);
  });
});

/** Layout metrics for one bench. */
function metrics(state: ProjectState, bench: Bench, ctx: BenchCtx) {
  const out: string[] = [];
  const holes = new Map<string, string>();
  const boxes: { id: string; x0: number; x1: number; z0: number; z1: number }[] = [];
  for (const item of bench.items) {
    const fp = ctx.footprint(item)!;
    const spots = legSpots(item, fp, ctx.grid);
    if ("hole" in item.at) {
      for (const s of spots) {
        if (!s.hole) out.push(`${item.id}.${s.name} off the grid`);
        else if (holes.has(s.hole)) out.push(`${item.id}.${s.name} in ${s.hole}, taken by ${holes.get(s.hole)}`);
        else holes.set(s.hole, item.id);
      }
      const sides = new Set(spots.map((s) => Math.sign(s.at[2] - ctx.grid.channelZ)));
      const part = state.parts?.find((p) => p.id === item.part);
      if (sides.size > 1 && part?.module !== "button") out.push(`${item.id} crosses the channel`);
    }
    const xs = spots.map((s) => s.at[0]);
    const zs = spots.map((s) => s.at[2]);
    boxes.push({ id: item.id, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
  }
  for (const w of bench.wires) for (const e of [w.a, w.b]) if ("hole" in e) {
    if (holes.has(e.hole)) out.push(`wire ${w.id} in ${e.hole}, taken by ${holes.get(e.hole)}`);
    else holes.set(e.hole, w.id);
  }
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      if (a.x0 < b.x1 - 0.1 && b.x0 < a.x1 - 0.1 && a.z0 < b.z1 - 0.1 && b.z0 < a.z1 - 0.1) out.push(`${a.id} on top of ${b.id}`);
    }
  return out;
}

describe("the automatic bench (28B.2)", () => {
  it("covers the 14 Colegio projects and the University's reference labs", () => {
    for (const id of ["COL-01", "COL-02", "COL-03", "COL-04", "COL-05", "COL-06", "COL-07", "COL-08", "COL-09", "COL-10", "UNO-03", "UNO-04", "UNO-05", "OBJ-01", "OBJ-04"]) expect(BENCHABLE, id).toContain(id);
  });

  for (const id of BENCHABLE)
    it(`${id}: valid, deterministic, and it connects exactly what the pins say`, () => {
      const s = labAssembly(id)!;
      const ctx = ctxOf(s);
      const bench = auto(s);
      expect(auto(s)).toEqual(bench);
      expect(metrics(s, bench, ctx)).toEqual([]);
      const got = benchPins(s, bench, ctx, signalsOf);
      for (const part of s.parts ?? []) expect(norm(got.pins.get(part.id) ?? {}), `${id} ${part.id}`).toEqual(norm(part.pins));
      expect(benchChecks(s, bench, ctx, signalsOf), id).toEqual([]);
      // the same schematic and code: applying the bench changes nothing in the netlist
      const back = applyBench(s, bench, ctx, signalsOf);
      expect(buildNetlist(back, catalog, NAMES).nets).toEqual(buildNetlist(s, catalog, NAMES).nets);
    });
});

describe("one truth: buses and bench", () => {
  it("deleting a wire on the bench takes the connection out of the schematic", () => {
    const s = labAssembly("COL-01")!;
    const ctx = ctxOf(s);
    const bench = auto(s);
    const signal = bench.wires.find((w) => w.id.startsWith("led~") && "board" in w.a && w.color !== "black" && w.color !== "red")!;
    const cut = { ...bench, wires: bench.wires.filter((w) => w !== signal) };
    const after = applyBench(s, cut, ctx, signalsOf);
    expect(after.parts![0]!.pins["ANODE"]).toBeUndefined();
    const nets = buildNetlist(after, catalog, NAMES).nets.map((n) => n.name);
    expect(nets.some((n) => /NC/.test(n))).toBe(true);
    expect(benchChecks(after, cut, ctx, signalsOf).map((w) => w.kind)).toContain("unconnected");
  });

  it("a pin changed by buses moves the part on the bench; nothing else moves", () => {
    const s = labAssembly("COL-02")!;
    const ctx = ctxOf(s);
    const bench = auto(s);
    expect(syncBench(s, bench, ctx, signalsOf, supplyMin)).toBe(bench);
    const moved: ProjectState = { ...s, parts: s.parts!.map((p) => (p.id === "yellow" ? { ...p, pins: { ANODE: "PD7" } } : p)) };
    const next = syncBench(moved, bench, ctx, signalsOf, supplyMin);
    expect(norm(benchPins(moved, next, ctx, signalsOf).pins.get("yellow")!)).toEqual({ ANODE: "PD7" });
    for (const id of ["red", "green"]) expect(next.items.find((i) => i.id === id)).toEqual(bench.items.find((i) => i.id === id));
    expect(metrics(moved, next, ctx)).toEqual([]);
  });

  it("a part added by buses gets placed; a deleted one leaves with its resistor and wires", () => {
    const s = labAssembly("COL-01")!;
    const ctx = ctxOf(s);
    const bench = auto(s);
    const added: ProjectState = { ...s, parts: [...s.parts!, { id: "button", module: "button", board: "arduino-uno-r3", pins: { OUT: "PD2" } }] };
    const ctx2 = ctxOf(added);
    const next = syncBench(added, bench, ctx2, signalsOf, supplyMin);
    expect(norm(benchPins(added, next, ctx2, signalsOf).pins.get("button")!)).toEqual({ OUT: "PD2" });
    const removed: ProjectState = { ...added, parts: added.parts!.filter((p) => p.id !== "led") };
    const after = syncBench(removed, next, ctxOf(removed), signalsOf, supplyMin);
    expect(after.items.some((i) => i.id.startsWith("led"))).toBe(false);
    expect(after.wires.some((w) => w.id.startsWith("led~"))).toBe(false);
    void ctx;
  });
});

describe("the catalogue's newer parts on the bench (línea P, P3)", () => {
  const uno = "arduino-uno-r3";
  const only = (module: string): ProjectState => {
    const part = { id: "p1", module, board: uno, pins: {} };
    const empty: ProjectState = { boards: [uno], links: [], increments: [], parts: [] };
    const c = connectPart(empty, catalog, part);
    return { ...empty, parts: [{ ...part, pins: c.pins, ...(c.address !== undefined ? { address: c.address } : {}) }] };
  };
  for (const module of [...new Set(CATALOG_PROJECTS.flatMap(([, parts]) => parts))])
    it(`${module}: nothing loose, and the pins the project has`, () => {
      const s = only(module);
      const ctx = ctxOf(s);
      const bench = auto(s);
      expect(benchChecks(s, bench, ctx, signalsOf)).toEqual([]);
      expect(norm(benchPins(s, bench, ctx, signalsOf).pins.get("p1") ?? {})).toEqual(norm(s.parts![0]!.pins));
    });
  it("the DS18B20 brings its 4.7 kΩ from the data leg to the + rail", () => {
    const s = only("ds18b20");
    const bench = auto(s);
    expect(bench.items.find((x) => x.id === "p1~r")?.ohms).toBe(4700);
  });
});

describe("the bench's own warnings", () => {
  const s = labAssembly("COL-03")!; // a button and an LED
  const ctx = ctxOf(s);
  const bench = auto(s);
  const kinds = (b: Bench) => benchChecks(s, b, ctx, signalsOf).map((w) => w.kind);

  it("an LED straight to a pin, without its resistor", () => {
    // take the resistor away and run a wire from the cathode's column to the − rail instead
    const led = bench.items.find((i) => i.id === "led")!;
    const k = legSpots(led, ctx.footprint(led)!, ctx.grid).find((p) => p.name === "K")!.hole!;
    const b: Bench = { ...bench, items: bench.items.filter((i) => i.id !== "led~r"), wires: [...bench.wires, { id: "u1", a: { hole: `a${k.slice(1)}` }, b: { hole: "T-40" }, color: "black" }] };
    expect(kinds(b)).toContain("noResistor");
  });

  it("5 V joined to GND is a short", () => {
    const b: Bench = { ...bench, wires: [...bench.wires, { id: "u2", a: { hole: "T+50" }, b: { hole: "T-50" }, color: "red" }] };
    expect(kinds(b)).toContain("short");
  });

  it("a button with its two sides in the same row does nothing", () => {
    const b: Bench = { ...bench, items: bench.items.map((i) => (i.id === "button" ? { ...i, at: { hole: "c50" }, rot: 1 } : i)) };
    expect(kinds(b)).toContain("buttonSameRow");
  });

  it("a leg off the grid", () => {
    const b: Bench = { ...bench, items: bench.items.map((i) => (i.id === "button" ? { ...i, at: { hole: "e63" } } : i)) };
    expect(kinds(b)).toContain("offHole");
  });

  it("a board pin the guided project uses, left unwired", () => {
    expect(benchChecks(s, { ...bench, wires: [] }, ctx, signalsOf, ["PD2"]).map((w) => w.kind)).toContain("boardPinFree");
  });

  it("the graph joins a button's pairs inside it", () => {
    const g = benchGraph(bench, ctx);
    expect(g.joins.find("p:button:OUT")).toBe(g.joins.find("p:button:OUT_B"));
    void footprintOfModel;
  });
});
