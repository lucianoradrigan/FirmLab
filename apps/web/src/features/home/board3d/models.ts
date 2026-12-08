import type * as Three from "three";
import type { Board, ProceduralModel } from "@/domain/board";
import type { Stage3d, StageOptions, ThreeModule } from "@/ui/stage3d/stage3d";
import { buildBoardScene, ESP32_PARTS } from "./esp32-scene";
import { buildGenericScene, genericStage } from "./generic-scene";
import { buildGlbScene } from "./glb-scene";
import { buildNucleoScene, NUCLEO_PARTS } from "./nucleo-scene";
import type { BoardScene } from "./scene";

/** A board model the explorer can draw: how to build it, which parts it can light, how to frame it. */
export interface BoardModel {
  /**
   * Draw the board. `onAnchors`: a model file reports the callout points it carries (scene units)
   * once loaded, and the callouts move to them.
   */
  build(
    T: ThreeModule,
    S: Stage3d,
    pack: Board,
    onFail: () => void,
    onAnchors?: (anchors: ReadonlyMap<string, Three.Vector3>) => void,
  ): BoardScene;
  /** The parts this model draws and can light up; null: any part id (a file or a generic drawing). */
  readonly parts: readonly string[] | null;
  /** The "home" catalogue key describing the model to screen readers ({{board}}: its short name). */
  readonly label: "board.model" | "board.modelNucleo" | "board.modelGeneric" | "board.modelFile";
  readonly stage: Omit<StageOptions, "reduce">;
}

// Each procedural model of pack-schema's PROCEDURAL_MODELS; the record type makes a missing one a
// compile error.
const PROCEDURAL: Readonly<Record<ProceduralModel, (board: Board) => BoardModel>> = {
  "esp32-devkitc": () => ({
    build: buildBoardScene,
    parts: ESP32_PARTS,
    label: "board.model",
    stage: {
      target: { x: 0.1, y: -0.15, z: 0 },
      radius: 10,
      fitWidth: 8.4,
      az: 1.22,
      el: 0.74,
      fov: 30,
      spin: false,
      sway: 0.16,
      zoom: [0.55, 1.4],
      dragOn: "canvas",
      ground: { w: 9.5, d: 4.6, y: -0.82 },
    },
  }),
  "nucleo-64": () => ({
    build: buildNucleoScene,
    parts: NUCLEO_PARTS,
    label: "board.modelNucleo",
    stage: {
      target: { x: 0, y: 0, z: 0 },
      radius: 13,
      // The board's diagonal from the start view, plus the morpho pins: nothing cut at the edges.
      fitWidth: 11.6,
      az: 1.1,
      el: 0.85,
      fov: 30,
      spin: false,
      sway: 0.16,
      zoom: [0.55, 1.4],
      dragOn: "canvas",
      ground: { w: 10, d: 8.5, y: -0.3 },
    },
  }),
  "generic-board": (board) => ({
    build: buildGenericScene,
    parts: null,
    label: "board.modelGeneric",
    stage: genericStage(board),
  }),
};

/** The model a board pack asks for: a drawn one, or its own file. */
export function modelOf(board: Board): BoardModel {
  if ("procedural" in board.model3d) return PROCEDURAL[board.model3d.procedural](board);
  return { build: buildGlbScene, parts: null, label: "board.modelFile", stage: genericStage(board) };
}

/** A callout anchor from the pack (mm) in model units (10 mm). */
export const anchorPoint = (anchor: readonly [number, number, number]): [number, number, number] => [
  anchor[0] / 10,
  anchor[1] / 10,
  anchor[2] / 10,
];
