import { type BenchCtx, benchChecks, type BenchWarning } from "@/domain/bench/connect";
import { boardPinSpots, fitOf } from "@/domain/bench/edit";
import { BOARD_AT, type Footprint, legSpots, type V3 } from "@/domain/bench/geometry";
import type { Bench, BenchEnd, BenchItem } from "@/domain/bench/model";
import type { Part, ProjectState } from "@/domain/integration";
import { modelFile } from "@/features/home/board3d/model-light";
import { benchContext, footprintOfModel, imageUrl, MODELS, modelUrl, partModel, resistorModel, signalsOf } from "@/platform/bench-registry";
import { getBoard, kitOf } from "@/platform/board-registry";
import type { SceneData } from "./scene";

// Etapa 28B.3: what the bench views need, from the project and its bench: the context (grid, board
// pins, footprints), the board's pins on the bench, the models' URLs and the warnings.

export interface BenchModel {
  readonly ctx: BenchCtx;
  readonly scene: SceneData;
  readonly warnings: readonly BenchWarning[];
}

export function benchModel(state: ProjectState, bench: Bench, light: "basic" | "high", expected: readonly string[] = [], label: (item: BenchItem) => string = (i) => i.id): BenchModel | null {
  const ctx = benchContext(state, bench);
  const boardId = state.boards[0];
  const board = boardId ? getBoard(boardId) : undefined;
  const kit = boardId ? kitOf(boardId) : undefined;
  if (!ctx || !board || !kit) return null;
  const parts = new Map((state.parts ?? []).map((p) => [p.id, p]));
  const model = board.model3d;
  const boardUrl = model && "src" in model && "frame" in model && model.frame === "board" ? modelFile(model, light) : null;
  const d = kit.kit.dimensions ?? board.dimensions;
  const scene: SceneData = {
    bench,
    ctx,
    boardSpots: boardPinSpots(kit),
    boardUrl,
    boardSize: [d?.width ?? 60, d?.height ?? 30],
    boardAt: BOARD_AT,
    breadboardUrl: modelUrl(bench.breadboard) ?? null,
    jumperUrl: modelUrl("jumper-pin") ?? null,
    modelUrl: (item) => {
      const fp = ctx.footprint(item);
      return fp && !fp.standIn ? (modelUrl(fp.model) ?? null) : null;
    },
    extras: (item) => {
      const fp = ctx.footprint(item);
      return (fp ? MODELS.get(fp.model)?.extras : undefined) ?? {};
    },
    label,
  };
  void parts;
  return { ctx, scene, warnings: benchChecks(state, bench, ctx, signalsOf, expected) };
}

/** The footprint of something not on the bench yet (a module from the drawer, a resistor). */
export function footprintFor(entry: { readonly module?: string; readonly ohms?: number; readonly part?: Part }): Footprint {
  // a resistor's leads bend, as on the bench (platform/bench-registry.ts): from a row into the rail
  if (entry.ohms !== undefined) return { ...footprintOfModel(resistorModel(entry.ohms), "resistor"), bendable: true };
  const part = entry.part ?? { module: entry.module ?? "led" };
  return footprintOfModel(partModel(part), part.module);
}

export function drawerImage(entry: { readonly module?: string; readonly ohms?: number; readonly part?: Part }): string | undefined {
  if (entry.ohms !== undefined) return imageUrl(resistorModel(entry.ohms));
  const part = entry.part ?? { module: entry.module ?? "led" };
  const m = partModel(part);
  return m ? imageUrl(m) : undefined;
}

/** A free place for an item on the breadboard, for placing it without dragging (keyboard, «Place»). */
export function firstFit(bench: Bench, ctx: BenchCtx, item: Omit<BenchItem, "at">, fp: Footprint): BenchItem | null {
  if (!fp.breadboard) return tableSpot(bench, ctx, item, fp);
  const rows = fp.joined ? ["e"] : ["d", "c", "b", "h", "g", "i"];
  for (let col = 2; col <= ctx.grid.columns; col++)
    for (const row of rows)
      for (const rot of fp.joined ? [0] : [0, 1]) {
        const candidate: BenchItem = { ...item, at: { hole: `${row}${col}` }, rot };
        if (fitOf(bench, ctx, candidate, fp).ok) return candidate;
      }
  return tableSpot(bench, ctx, item, fp);
}

function tableSpot(bench: Bench, ctx: BenchCtx, item: Omit<BenchItem, "at">, fp: Footprint): BenchItem {
  let x = -70;
  for (const o of bench.items)
    if ("table" in o.at) {
      const ofp = ctx.footprint(o);
      x = Math.max(x, o.at.table[0] + (ofp ? ofp.size[0] / 2 : 20) + 12);
    }
  return { ...item, at: { table: [Math.round(x + fp.size[0] / 2), Math.round(48 + fp.size[2] / 2)] }, rot: 0 };
}

/** Every place a wire can start or end, for wiring with the keyboard. */
export function wireEnds(bench: Bench, ctx: BenchCtx, legLabel: (item: BenchItem, pin: string) => string, rowLabel: (col: number, half: "top" | "bottom") => string, railLabel: (id: string) => string): { key: string; label: string; end: BenchEnd }[] {
  const out: { key: string; label: string; end: BenchEnd }[] = [];
  for (const p of ctx.boardPins) if (p.kind !== "other") out.push({ key: `b:${p.id}`, label: p.label, end: { board: p.id } });
  const taken = new Set<string>();
  for (const item of bench.items) {
    const fp = ctx.footprint(item);
    if (!fp) continue;
    for (const s of legSpots(item, fp, ctx.grid)) {
      if (s.hole) taken.add(s.hole);
      if ("table" in item.at) out.push({ key: `p:${item.id}:${s.name}`, label: legLabel(item, s.name), end: { item: item.id, pin: s.name } });
    }
  }
  for (const w of bench.wires) for (const e of [w.a, w.b]) if ("hole" in e) taken.add(e.hole);
  // each row (five joined holes) by its first free hole; each rail by its first free hole
  for (const [group, holes] of ctx.grid.groups) {
    const free = holes.find((h) => !taken.has(h));
    if (!free) continue;
    const rail = ctx.grid.rails.find((r) => free.startsWith(r.id));
    if (rail) out.push({ key: `h:${group}`, label: railLabel(rail.id), end: { hole: free } });
    else {
      const col = Number(free.slice(1));
      out.push({ key: `h:${group}`, label: rowLabel(col, "abcde".includes(free[0]!) ? "top" : "bottom"), end: { hole: free } });
    }
  }
  return out;
}

export type { V3 };
