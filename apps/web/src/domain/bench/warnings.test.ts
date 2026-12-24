// @vitest-environment node
import { describe, expect, it } from "vitest";
import { labAssembly } from "@/content/lab-assemblies";
import type { ProjectState } from "@/domain/integration";
import { MODULES } from "@/platform/module-registry";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { type BenchCtx, benchChecks, benchPins } from "./connect";
import { anchorFor, dropSpot, fitOf } from "./edit";
import { legSpots } from "./geometry";
import { currentStep, guideSteps, nextMove, startBench } from "./guide";
import { autoBench } from "./layout";
import type { Bench, BenchItem } from "./model";

// Etapa 28.1.1: a false warning is worse than none. Every correct way to build a part gives no
// warning; every real mistake gives its own.

const supplyMin = (m: string) => MODULES.get(m)?.supply?.min;
const setup = (id: string) => {
  const s = labAssembly(id)!;
  const ctx = benchContext(s, { breadboard: "protoboard-830" })!;
  return { s, ctx, bench: autoBench(s, ctx, signalsOf, supplyMin) };
};
const kinds = (s: ProjectState, b: Bench, ctx: BenchCtx) => benchChecks(s, b, ctx, signalsOf).map((w) => w.kind);
const legs = (item: BenchItem, ctx: BenchCtx) => new Map(legSpots(item, ctx.footprint(item)!, ctx.grid).map((l) => [l.name, l.hole]));

/** The same part placed so that the legs of each pair trade holes (the part turned the other way). */
function flipped(item: BenchItem, ctx: BenchCtx, pairs: readonly (readonly [string, string])[]): BenchItem {
  const was = legs(item, ctx);
  for (const hole of ctx.grid.holes.keys())
    for (const rot of [0, 1, 2, 3]) {
      const cand = { ...item, at: { hole }, rot };
      const now = legs(cand, ctx);
      if (pairs.every(([a, b]) => now.get(a) === was.get(b) && now.get(b) === was.get(a))) return cand;
    }
  throw new Error(`no flipped placement for ${item.id}`);
}
const swapItem = (b: Bench, id: string, ctx: BenchCtx, pairs: readonly (readonly [string, string])[]): Bench => ({ ...b, items: b.items.map((i) => (i.id === id ? flipped(i, ctx, pairs) : i)) });

/** A free hole of the same column group (the row farthest from the legs). */
const sameGroup = (hole: string) => (/^[a-e]/.test(hole) ? `a${hole.slice(1)}` : `j${hole.slice(1)}`);

describe("an LED's resistor may sit on either side", () => {
  const { s, ctx } = setup("COL-01");
  const pin = ctx.boardPins.find((b) => b.node === "PB5")!.id;
  const gnd = ctx.boardPins.find((b) => b.kind === "gnd")!.id;
  const led: BenchItem = { id: "led", part: "led", at: { hole: "e10" }, rot: 0 };
  const res: BenchItem = { id: "r1", ohms: 220, at: { hole: "f30" }, rot: 0 };
  const l = legs(led, ctx);
  const r = legs(res, ctx);
  const A = l.get("ANODE")!;
  const K = l.get("K")!;
  const R1 = r.get("1")!;
  const R2 = r.get("2")!;
  const bench = (wires: [string | { board: string }, string | { board: string }][]): Bench => ({
    breadboard: "protoboard-830",
    items: [led, res],
    wires: wires.map(([a, b], i) => ({ id: `w${i}`, a: typeof a === "string" ? { hole: a } : a, b: typeof b === "string" ? { hole: b } : b, color: "blue" })),
  });

  it("on the anode's side (pin → resistor → LED → GND): no warning", () => {
    const b = bench([[{ board: pin }, sameGroup(R1)], [sameGroup(R2), sameGroup(A)], [sameGroup(K), { board: gnd }]]);
    expect(kinds(s, b, ctx)).toEqual([]);
    expect(benchPins(s, b, ctx, signalsOf).resistors.get("led")).toBe(220);
  });

  it("on the cathode's side (pin → LED → resistor → GND): no warning, and the resistor counts", () => {
    const b = bench([[{ board: pin }, sameGroup(A)], [sameGroup(K), sameGroup(R1)], [sameGroup(R2), { board: gnd }]]);
    expect(kinds(s, b, ctx)).toEqual([]);
    const got = benchPins(s, b, ctx, signalsOf);
    expect(got.pins.get("led")).toEqual({ ANODE: "PB5" });
    expect(got.resistors.get("led")).toBe(220);
  });

  it("with no resistor at all: noResistor, and only that", () => {
    const b = bench([[{ board: pin }, sameGroup(A)], [sameGroup(K), { board: gnd }]]);
    expect(kinds(s, b, ctx).filter((k) => k !== "unconnected")).toEqual(["noResistor"]);
  });

  it("reversed (anode toward GND, cathode toward the pin): ledReversed, and only that", () => {
    const b = bench([[{ board: pin }, sameGroup(R1)], [sameGroup(R2), sameGroup(K)], [sameGroup(A), { board: gnd }]]);
    expect(kinds(s, b, ctx)).toEqual(["ledReversed"]);
  });

  it("reversed with the resistor on the other side: ledReversed", () => {
    const b = bench([[{ board: pin }, sameGroup(K)], [sameGroup(A), sameGroup(R1)], [sameGroup(R2), { board: gnd }]]);
    expect(kinds(s, b, ctx)).toEqual(["ledReversed"]);
  });

  it("the automatic bench's LED turned round: ledReversed", () => {
    const { s: s2, ctx: c2, bench: b2 } = setup("COL-01");
    expect(kinds(s2, b2, c2)).toEqual([]);
    expect(kinds(s2, swapItem(b2, "led", c2, [["ANODE", "K"]]), c2)).toEqual(["ledReversed"]);
  });

  it("the guided step takes the resistor on the cathode's side as done", () => {
    const steps = guideSteps(s, ctx, signalsOf, supplyMin);
    const power: Bench["wires"] = [];
    const b = bench([[{ board: pin }, sameGroup(A)], [sameGroup(K), sameGroup(R1)], [sameGroup(R2), "T-3"], [{ board: gnd }, "T-5"]]);
    const fivev = ctx.boardPins.find((p) => p.node === "5V")!.id;
    const full: Bench = { ...b, wires: [...b.wires, ...power, { id: "p5", a: { board: fivev }, b: { hole: "T+3" }, color: "red" }] };
    expect(kinds(s, full, ctx)).toEqual([]);
    expect(currentStep(steps, s, full, ctx, signalsOf)).toBeNull();
  });
});

describe("parts without polarity work either way round", () => {
  it.each([
    ["COL-04", "knob", [["1", "3"]]],
    ["COL-05", "ldr", [["1", "DIVIDER"]]],
    ["COL-03", "button", [["OUT", "2_B"], ["OUT_B", "2"]]],
  ] as const)("%s: %s turned round gives no warning", (id, item, pairs) => {
    const { s, ctx, bench } = setup(id);
    expect(kinds(s, bench, ctx)).toEqual([]);
    const b = swapItem(bench, item, ctx, pairs);
    expect(kinds(s, b, ctx)).toEqual([]);
    // and the signal still reaches its pin
    const part = s.parts!.find((p) => p.id === item)!;
    expect(benchPins(s, b, ctx, signalsOf).pins.get(item)).toEqual(part.pins);
  });

  it("the passive buzzer turned round gives no warning", () => {
    const { s, ctx, bench } = setup("COL-06");
    const id = bench.items.find((i) => s.parts!.find((p) => p.id === i.part)?.module === "buzzer-passive")?.id;
    if (!id) return expect(s.parts!.some((p) => p.module === "buzzer-passive")).toBe(false);
    expect(kinds(s, bench, ctx)).toEqual([]);
    expect(kinds(s, swapItem(bench, id, ctx, [["IN", "GND"]]), ctx)).toEqual([]);
  });
});

describe("the reference layout with fewer wires (28.1.2)", () => {
  it("the traffic light: each LED needs one wire, its resistor goes straight into the − rail", () => {
    const { s, ctx, bench } = setup("COL-02");
    for (const p of s.parts!) {
      expect(bench.wires.filter((w) => w.id.startsWith(`${p.id}~`)), p.id).toHaveLength(1);
      const r = bench.items.find((i) => i.id === `${p.id}~r`)!;
      const holes = [...legs(r, ctx).values()];
      expect(holes.some((h) => h!.startsWith("T-")), p.id).toBe(true);
    }
    expect(kinds(s, bench, ctx)).toEqual([]);
    expect(bench.wires).toHaveLength(2 + 3); // the rails' power, and one per LED
  });

  it("a resistor dropped where its ghost shows lands where the ghost is (28.1.7)", () => {
    const { s, ctx, bench } = setup("COL-02");
    for (const p of s.parts!) {
      const ghost = bench.items.find((i) => i.id === `${p.id}~r`)!;
      const fp = ctx.footprint(ghost)!;
      const spots = legSpots(ghost, fp, ctx.grid);
      // the student holds it by its middle and lets go over the middle of the blue ghost
      const x = spots.reduce((a, l) => a + l.at[0], 0) / spots.length;
      const z = spots.reduce((a, l) => a + l.at[2], 0) / spots.length;
      const hole = anchorFor(ctx.grid, fp, ghost.rot, x, z)!;
      const dropped = { ...ghost, at: { hole } };
      expect(legs(dropped, ctx), p.id).toEqual(legs(ghost, ctx));
    }
  });

  it("a part dragged over its ghost takes the ghost's place and turn, from an empty bench (28.1.7)", () => {
    const { s, ctx } = setup("COL-02");
    const steps = guideSteps(s, ctx, signalsOf, supplyMin);
    let bench: Bench = { breadboard: "protoboard-830", items: [], wires: steps[0]!.ghost.wires };
    for (const step of steps.slice(1)) {
      for (const g of step.ghost.items) {
        const fp = ctx.footprint(g)!;
        const spots = legSpots(g, fp, ctx.grid);
        const x = spots.reduce((a, l) => a + l.at[0], 0) / spots.length;
        const z = spots.reduce((a, l) => a + l.at[2], 0) / spots.length;
        // straight from the drawer: not turned yet, and no id of its own
        const probe: BenchItem = { id: "~probe", rot: 0, at: { table: [0, 0] }, ...(g.part ? { part: g.part } : {}), ...(g.ohms !== undefined ? { ohms: g.ohms } : {}) };
        const spot = dropSpot(bench, ctx, probe, fp, 0, x, z, step.ghost);
        expect(spot, g.id).toEqual({ at: (g.at as { hole: string }).hole, rot: g.rot });
        bench = { ...bench, items: [...bench.items, g] };
      }
    }
  });

  it("over its ghost with the ghost's rail hole taken, a resistor never lands somewhere that connects wrong", () => {
    const { s, ctx } = setup("COL-02");
    const steps = guideSteps(s, ctx, signalsOf, supplyMin);
    const ghost = steps[1]!.ghost;
    const r = ghost.items.find((i) => i.ohms !== undefined)!;
    const fp = ctx.footprint(r)!;
    const rail = legSpots(r, fp, ctx.grid).find((l) => l.hole!.startsWith("T-"))!.hole!;
    const bench: Bench = { breadboard: "protoboard-830", items: [], wires: [{ id: "w", a: { board: "POWER:6" }, b: { hole: rail }, color: "black" }] };
    const spots = legSpots(r, fp, ctx.grid);
    const x = spots.reduce((a, l) => a + l.at[0], 0) / spots.length;
    const z = spots.reduce((a, l) => a + l.at[2], 0) / spots.length;
    const probe: BenchItem = { id: "~probe", rot: 0, at: { table: [0, 0] }, ohms: 220 };
    const spot = dropSpot(bench, ctx, probe, fp, 0, x, z, ghost);
    // no free spot connects the LED's column to the − rail here: the ghost's own spot, shown red
    expect(spot).toEqual({ at: (r.at as { hole: string }).hole, rot: r.rot });
    expect(fitOf(bench, ctx, { ...probe, at: { hole: spot.at! }, rot: spot.rot }, fp).problems).toEqual(["taken"]);
  });
});

describe("scaffolding and «Next step» (28.1.2)", () => {
  it("each level starts as it says", () => {
    const { s, ctx, bench } = setup("COL-03");
    expect(startBench("completo", s, ctx, signalsOf, supplyMin)).toEqual(bench);
    const parts = startBench("piezas", s, ctx, signalsOf, supplyMin);
    expect(parts.items).toEqual(bench.items);
    expect(parts.wires).toEqual([]);
    expect(startBench("nada", s, ctx, signalsOf, supplyMin).items).toEqual([]);
  });

  it.each(["COL-01", "COL-02", "COL-03", "COL-04", "COL-05", "COL-10"])("%s: «Next step» alone builds it, one thing at a time", (id) => {
    const { s, ctx } = setup(id);
    const steps = guideSteps(s, ctx, signalsOf, supplyMin);
    let b: Bench = startBench("nada", s, ctx, signalsOf, supplyMin);
    let moves = 0;
    for (let guard = 0; guard < 60; guard++) {
      const now = currentStep(steps, s, b, ctx, signalsOf);
      if (now === null) break;
      const next = nextMove(steps, now, b, ctx);
      expect(next, `${id} step ${now}`).not.toBeNull();
      // one thing: one item or one wire more (or a part moved)
      const added = next!.bench.items.length - b.items.length + next!.bench.wires.length - b.wires.length;
      expect(added === 1 || next!.move.kind === "move").toBe(true);
      b = next!.bench;
      moves++;
    }
    expect(currentStep(steps, s, b, ctx, signalsOf)).toBeNull();
    expect(kinds(s, b, ctx)).toEqual([]);
    expect(moves).toBeGreaterThan(1);
  });

  it("from parts already in place it adds only the wires", () => {
    const { s, ctx } = setup("COL-03");
    const steps = guideSteps(s, ctx, signalsOf, supplyMin);
    let b = startBench("piezas", s, ctx, signalsOf, supplyMin);
    const items = b.items.length;
    for (let i = 0; i < 30 && currentStep(steps, s, b, ctx, signalsOf) !== null; i++) b = nextMove(steps, currentStep(steps, s, b, ctx, signalsOf)!, b, ctx)!.bench;
    expect(b.items).toHaveLength(items);
    expect(kinds(s, b, ctx)).toEqual([]);
  });
});

// Línea T, T2b.3: the battery holder. Its − joins the board's GND, its + only reaches a motor.
describe("the battery holder", () => {
  const wiresOf = (b: Bench, item: string, pin: string) => b.wires.filter((w) => [w.a, w.b].some((e) => "item" in e && e.item === item && e.pin === pin));
  const without = (b: Bench, gone: readonly { id: string }[]): Bench => ({ ...b, wires: b.wires.filter((w) => !gone.some((g) => g.id === w.id)) });
  const wire = (b: Bench, a: Bench["wires"][number]["a"], z: Bench["wires"][number]["b"]): Bench => ({ ...b, wires: [...b.wires, { id: "extra", a, b: z, color: "red" }] });

  for (const [id, motor, supply] of [
    ["COL-13", "fan", "VM"],
    ["COL-14", "door", "VCC"],
  ] as const)
    describe(id, () => {
      const { s, ctx, bench } = setup(id);
      const board = (node: string) => ({ board: ctx.boardPins.find((p) => p.node === node)!.id });
      const plus = { item: bench.items.find((i) => i.part === "holder")!.id, pin: "PLUS" };
      const minus = { ...plus, pin: "GND" };
      const vm = { item: bench.items.find((i) => i.part === motor)!.id, pin: supply };

      it("the automatic bench is right: no warning at all", () => {
        expect(kinds(s, bench, ctx)).toEqual([]);
        expect(wiresOf(bench, plus.item, "PLUS")).toHaveLength(1);
      });

      it("its + on 5V, on VIN or on a pin of the board", () => {
        for (const node of ["5V", "VIN", "PC5"]) expect(kinds(s, wire(bench, plus, board(node)), ctx), node).toContain("batteryToBoard");
      });

      it("its two wires together", () => {
        expect(kinds(s, wire(bench, plus, minus), ctx)).toContain("batteryShort");
      });

      it("its − not joined to the board's GND", () => {
        expect(kinds(s, without(bench, wiresOf(bench, minus.item, "GND")), ctx)).toContain("noCommonGround");
      });

      it("the motor fed from a pin, from 5V, or from nothing", () => {
        const cut = without(bench, wiresOf(bench, plus.item, "PLUS"));
        expect(kinds(s, wire(cut, vm, board("PC5")), ctx)).toContain("motorFromPin");
        expect(kinds(s, wire(cut, vm, board("5V")), ctx)).toContain("motorFromBoard");
        expect(kinds(s, cut, ctx)).toContain("noMotorSupply");
      });
    });
});
