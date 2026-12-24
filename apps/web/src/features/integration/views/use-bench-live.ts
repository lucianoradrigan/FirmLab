import { useMemo } from "react";
import type { ProjectState } from "@/domain/integration";
import { NO_LIVE, sceneFrom, sceneKey, sceneOf, sceneParts } from "@/domain/parts/scene-live";
import type { BenchLive } from "@/features/bench/BenchEditor";
import { useShafts } from "@/features/parts/sim/use-shafts";
import { catalog } from "@/platform/module-registry";
import { useProjectOff, useProjectRuns, useProjectViews } from "./project-live";

// Línea T, T2.5: the project's bench («This is how it will look») acts too while its board runs
// here: the same scene, from the same recording, as the 3D assembly. Its parts are moved from the
// board's own panel, so here a click still chooses the part.

const nothing = () => {};

export function useBenchLive(state: ProjectState): BenchLive | undefined {
  const runs = useProjectRuns();
  const views = useProjectViews();
  const board = state.boards.length === 1 ? state.boards[0] : undefined;
  const run = board ? runs.get(board) : undefined;
  const view = board ? views.get(board) : undefined;
  const parts = useMemo(() => (board ? sceneParts(state.parts ?? [], board, catalog.module) : []), [state.parts, board]);
  const frame = useMemo(() => {
    if (!run) return undefined;
    const next = run.playback.frames();
    const angles = new Map<string, number>();
    let before = "";
    return () => {
      const now = sceneFrom(run.playback, run.shafts, parts, next(performance.now()), angles);
      const key = sceneKey(now);
      if (key === before) return null;
      before = key;
      return { ...NO_LIVE, ...now, off: run.shafts.allOff() };
    };
  }, [run, parts]);
  const off = useProjectOff();
  const shaftNow = useShafts(run?.playback, run?.shafts, parts);
  return useMemo(() => {
    if (!run || !view || !frame) return undefined;
    const scene = sceneOf(parts, {
      pins: view.pins,
      light: (pin) => view.light.get(pin) ?? 0,
      angle: (pin) => view.angles.get(pin) ?? null,
      device: (id) => view.devices.get(id) ?? null,
      shaft: (id) => shaftNow.get(id) ?? null,
    });
    return { scene: { ...NO_LIVE, ...scene, off }, frame, running: false, onPress: nothing, onKnob: nothing, onCm: nothing, onKey: nothing, onSwitch: nothing };
  }, [run, view, frame, parts, shaftNow, off]);
}
