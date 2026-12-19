import type { ProjectState } from "../integration";
import { mcuPinOf } from "../project-wiring";
import { type BenchCtx, benchChecks, benchGraph, benchPins } from "./connect";
import { autoBench } from "./layout";
import type { Bench } from "./model";

// Etapa 28B.5: the guided build of a Colegio project on the bench. The automatic bench, cut in
// steps: first the breadboard's power (its rails to 5 V and GND), then each part with what goes with
// it (an LED's resistor, the wires). Each step shows its ghost; it is done when what the student
// built connects the same (any equivalent row or rail is fine), not when it uses the same holes.

export type GuideStep =
  | { readonly kind: "power"; readonly ghost: Bench }
  | { readonly kind: "part"; readonly part: string; readonly module: string; readonly ghost: Bench };

const owner = (id: string) => id.split("~")[0]!;

export function guideSteps(state: ProjectState, ctx: BenchCtx, signalsOf: (m: string) => readonly string[], supplyMin?: (m: string) => number | undefined): GuideStep[] {
  const full = autoBench(state, ctx, signalsOf, supplyMin);
  const power = full.wires.filter((w) => w.id.startsWith("feed~"));
  const steps: GuideStep[] = [];
  if (power.length) steps.push({ kind: "power", ghost: { breadboard: full.breadboard, items: [], wires: power } });
  for (const part of state.parts ?? []) {
    const items = full.items.filter((i) => (i.part ?? owner(i.id)) === part.id);
    const wires = full.wires.filter((w) => owner(w.id) === part.id);
    if (items.length || wires.length) steps.push({ kind: "part", part: part.id, module: part.module, ghost: { breadboard: full.breadboard, items, wires } });
  }
  return steps;
}

const norm = (v: string | undefined) => (v ? mcuPinOf(v) : "");

/** Whether the student's bench already does what a step asks. */
export function stepDone(step: GuideStep, state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (m: string) => readonly string[]): boolean {
  if (step.kind === "power") {
    // some rail fed from the supply and some from ground (whichever ones)
    const g = benchGraph(bench, ctx);
    const supply = new Set(ctx.boardPins.filter((p) => p.kind === "power").map((p) => `b:${p.node}`));
    const rails = ctx.grid.rails.map((r) => g.net(`h:${ctx.grid.group.get(`${r.id}1`)}`));
    return rails.some((n) => n.some((k) => supply.has(k))) && rails.some((n) => n.includes("b:GND"));
  }
  const part = state.parts?.find((p) => p.id === step.part);
  if (!part || !bench.items.some((i) => i.part === part.id)) return false;
  const got = benchPins(state, bench, ctx, signalsOf).pins.get(part.id) ?? {};
  if (!signalsOf(part.module).every((s) => norm(got[s]) === norm(part.pins[s]))) return false;
  const item = bench.items.find((i) => i.part === part.id)!;
  return !benchChecks(state, bench, ctx, signalsOf).some((w) => "item" in w && w.item === item.id);
}

/** The first step not done yet (null: all done). */
export function currentStep(steps: readonly GuideStep[], state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (m: string) => readonly string[]): number | null {
  const i = steps.findIndex((s) => !stepDone(s, state, bench, ctx, signalsOf));
  return i < 0 ? null : i;
}
