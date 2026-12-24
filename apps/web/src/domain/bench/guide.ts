import type { ProjectState } from "../integration";
import { mcuPinOf } from "../project-wiring";
import { type BenchCtx, benchChecks, benchGraph, benchPins, endNode } from "./connect";
import { legSpots } from "./geometry";
import { autoBench, sourcesFirst } from "./layout";
import type { Bench, BenchEnd, BenchItem } from "./model";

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
  for (const part of sourcesFirst(state.parts ?? [])) {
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
  // the part's own warnings and its helpers' (a divider's resistor left with a leg in the air)
  return !benchChecks(state, bench, ctx, signalsOf).some((w) => "item" in w && (w.item === item.id || owner(w.item) === part.id));
}

/** The first step not done yet (null: all done). */
export function currentStep(steps: readonly GuideStep[], state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (m: string) => readonly string[]): number | null {
  const i = steps.findIndex((s) => !stepDone(s, state, bench, ctx, signalsOf));
  return i < 0 ? null : i;
}

// ---- Etapa 28.1.2: scaffolding and «Next step» ------------------------------------------------------

export type StartLevel = "completo" | "piezas" | "nada";

/** How a project's bench starts: built, with the parts in place and no wires, or empty. */
export function startBench(level: StartLevel, state: ProjectState, ctx: BenchCtx, signalsOf: (m: string) => readonly string[], supplyMin?: (m: string) => number | undefined): Bench {
  const full = autoBench(state, ctx, signalsOf, supplyMin);
  if (level === "completo") return full;
  if (level === "piezas") return { ...full, wires: [] };
  return { breadboard: full.breadboard, items: [], wires: [] };
}

export type NextMove =
  | { readonly kind: "part"; readonly part: string }
  | { readonly kind: "move"; readonly part: string }
  | { readonly kind: "resistor"; readonly ohms: number }
  | { readonly kind: "wire"; readonly a: BenchEnd; readonly b: BenchEnd };

const sameAt = (a: BenchItem, b: BenchItem) => JSON.stringify(a.at) === JSON.stringify(b.at) && a.rot === b.rot;

/**
 * One move toward the current step, as a teacher beside the student would make it: the step's part
 * where the ghost has it, then its resistor, then one wire at a time (a wire whose ends the student
 * already joined some other way is skipped). Null: the step needs nothing the guide can add.
 */
export function nextMove(steps: readonly GuideStep[], now: number, bench: Bench, ctx: BenchCtx): { readonly bench: Bench; readonly move: NextMove } | null {
  // the current step first; then what earlier steps laid that is still missing (the bottom rails'
  // power, which the first step does not need but a later part does)
  for (const i of [now, ...steps.keys()]) {
    if (i > now) break;
    const r = moveFor(steps[i]!, bench, ctx);
    if (r) return r;
  }
  return null;
}

function moveFor(step: GuideStep, bench: Bench, ctx: BenchCtx): { readonly bench: Bench; readonly move: NextMove } | null {
  const g = benchGraph(bench, ctx);
  const occupied = (item: BenchItem, ignore?: string) => {
    const fp = ctx.footprint(item);
    if (!fp || !("hole" in item.at)) return false;
    const mine = new Set(legSpots(item, fp, ctx.grid).map((l) => l.hole));
    return bench.items.some((o) => {
      if (o.id === ignore || o.id === item.id) return false;
      const ofp = ctx.footprint(o);
      return ofp ? legSpots(o, ofp, ctx.grid).some((l) => l.hole && mine.has(l.hole)) : false;
    });
  };
  for (const ghost of step.ghost.items) {
    const have = bench.items.find((i) => (ghost.part ? i.part === ghost.part : i.id === ghost.id));
    if (!have) {
      if (occupied(ghost)) return null;
      const move: NextMove = ghost.part ? { kind: "part", part: ghost.part } : { kind: "resistor", ohms: ghost.ohms ?? 220 };
      return { bench: { ...bench, items: [...bench.items, ghost] }, move };
    }
    if (ghost.part && !sameAt(have, ghost) && step.kind === "part" && !occupied(ghost, have.id)) {
      // the part is elsewhere and the step is not done: the guide puts it where its wires go
      return { bench: { ...bench, items: bench.items.map((i) => (i === have ? { ...have, at: ghost.at, rot: ghost.rot } : i)) }, move: { kind: "move", part: ghost.part } };
    }
  }
  for (const w of step.ghost.wires) {
    const a = endNode(w.a, ctx);
    const b = endNode(w.b, ctx);
    if (a && b && g.joins.find(a) === g.joins.find(b)) continue;
    const id = bench.wires.some((x) => x.id === w.id) ? `${w.id}~${bench.wires.length}` : w.id;
    return { bench: { ...bench, wires: [...bench.wires, { ...w, id }] }, move: { kind: "wire", a: w.a, b: w.b } };
  }
  return null;
}
