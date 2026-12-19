// @vitest-environment node
import { describe, expect, it } from "vitest";
import { labAssembly } from "@/content/lab-assemblies";
import type { ProjectState } from "@/domain/integration";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { MODULES } from "@/platform/module-registry";
import { benchPins } from "./connect";
import { addWire, deleteItem, fitOf, moveItem, wireColorFor } from "./edit";
import { legSpots } from "./geometry";
import { currentStep, guideSteps, stepDone } from "./guide";
import { autoBench } from "./layout";
import type { Bench } from "./model";

const supplyMin = (m: string) => MODULES.get(m)?.supply?.min;
const empty: Bench = { breadboard: "protoboard-830", items: [], wires: [] };
const s = labAssembly("COL-01")!; // one LED on PB5 (D13)
const ctx = benchContext(s, empty)!;
const led = { id: "led", part: "led", rot: 0 };

describe("placing on the breadboard", () => {
  it("fits in free holes; not across the channel, not off the grid, not on a taken hole", () => {
    expect(fitOf(empty, ctx, { ...led, at: { hole: "c10" } }, ctx.footprint({ ...led, at: { hole: "c10" } })!).ok).toBe(true);
    // a resistor turned a quarter at row e: one of the two turns puts its other leg past the channel
    const problems = [1, 3].flatMap((rot) => {
      const across = { id: "r", ohms: 220, at: { hole: "e10" }, rot };
      return fitOf(empty, ctx, across, ctx.footprint(across)!).problems;
    });
    expect(problems).toContain("channel");
    const off = { ...led, at: { hole: "c63" } };
    expect(fitOf(empty, ctx, off, ctx.footprint(off)!).problems).toContain("off");
    const r: Bench = { ...empty, items: [{ id: "r", ohms: 220, at: { hole: "c11" }, rot: 0 }] };
    expect(fitOf(r, ctx, { ...led, at: { hole: "c10" } }, ctx.footprint({ ...led, at: { hole: "c10" } })!).problems).toContain("taken");
  });

  it("moving a part along the breadboard takes the wires of its rows with it", () => {
    const b = autoBench(s, ctx, signalsOf, supplyMin);
    const moved = moveItem(b, ctx, "led", { hole: "d40" }, 0);
    const before = benchPins(s, b, ctx, signalsOf).pins.get("led");
    // the resistor stayed: the LED's anode row lost it, so the pin no longer reaches it…
    expect(moved.items.find((i) => i.id === "led")!.at).toEqual({ hole: "d40" });
    // …but the wire to GND that was in the cathode's row came along
    const k = legSpots(moved.items.find((i) => i.id === "led")!, ctx.footprint({ ...led, at: { hole: "d40" } })!, ctx.grid).find((l) => l.name === "K")!;
    expect(moved.wires.some((w) => [w.a, w.b].some((e) => "hole" in e && ctx.grid.group.get(e.hole) === ctx.grid.group.get(k.hole!)))).toBe(true);
    expect(before).toBeDefined();
  });

  it("deleting a part on the table takes the wires on its legs", () => {
    const st = labAssembly("COL-10")!;
    const c = benchContext(st, empty)!;
    const b = autoBench(st, c, signalsOf, supplyMin);
    const servo = b.items.find((i) => i.part && st.parts!.find((p) => p.id === i.part)?.module === "servo")!;
    const after = deleteItem(b, servo.id);
    expect(after.wires.some((w) => [w.a, w.b].some((e) => "item" in e && e.item === servo.id))).toBe(false);
  });
});

describe("a new wire's colour", () => {
  it("red to 5 V, black to GND, a signal colour otherwise", () => {
    const five = ctx.boardPins.find((p) => p.node === "5V")!;
    const gnd = ctx.boardPins.find((p) => p.node === "GND")!;
    const d13 = ctx.boardPins.find((p) => p.kind === "io")!;
    expect(wireColorFor(empty, ctx, { board: five.id }, { hole: "a5" })).toBe("red");
    expect(wireColorFor(empty, ctx, { board: gnd.id }, { hole: "a5" })).toBe("black");
    expect(wireColorFor(empty, ctx, { hole: "a7" }, { hole: "T-3" })).toBe("black");
    expect(["yellow", "green", "blue", "orange", "purple", "white"]).toContain(wireColorFor(empty, ctx, { board: d13.id }, { hole: "a5" }));
    expect(addWire(empty, ctx, { hole: "a5" }, { hole: "a5" })).toBeNull();
  });
});

describe("the guided build", () => {
  it("power first, then each part; all done on the automatic bench, none on an empty one", () => {
    const st = labAssembly("COL-02")!;
    const c = benchContext(st, empty)!;
    const steps = guideSteps(st, c, signalsOf, supplyMin);
    expect(steps.map((x) => (x.kind === "part" ? x.part : x.kind))).toEqual(["power", "red", "yellow", "green"]);
    expect(currentStep(steps, st, empty, c, signalsOf)).toBe(0);
    expect(currentStep(steps, st, autoBench(st, c, signalsOf, supplyMin), c, signalsOf)).toBeNull();
  });

  it("any equivalent row is fine: the same LED one block to the right still counts", () => {
    const st: ProjectState = s;
    const steps = guideSteps(st, ctx, signalsOf, supplyMin);
    const part = steps.find((x) => x.kind === "part")!;
    const shift = (h: string) => h.replace(/^([a-j])(\d+)$/, (_, r: string, n: string) => `${r}${Number(n) + 20}`);
    const ghost = part.ghost;
    const moved: Bench = {
      ...ghost,
      items: ghost.items.map((i) => ("hole" in i.at ? { ...i, at: { hole: shift(i.at.hole) } } : i)),
      wires: ghost.wires.map((w) => ({ ...w, a: "hole" in w.a ? { hole: shift(w.a.hole) } : w.a, b: "hole" in w.b && !/^[TB]/.test(w.b.hole) ? { hole: shift(w.b.hole) } : w.b })),
    };
    const power = steps.find((x) => x.kind === "power")!.ghost.wires;
    expect(stepDone(part, st, { ...moved, wires: [...moved.wires, ...power] }, ctx, signalsOf)).toBe(true);
    expect(stepDone(part, st, { ...moved, items: moved.items.filter((i) => i.ohms === undefined), wires: [...moved.wires, ...power] }, ctx, signalsOf)).toBe(false);
  });
});
