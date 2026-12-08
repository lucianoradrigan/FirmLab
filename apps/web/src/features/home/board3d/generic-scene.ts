// Any board without its own model: a PCB of the pack's size with its header pins (from the pin
// list), the microcontroller in the middle and a USB port at one end. It draws what the pack says
// and nothing more, so a custom board looks like itself, not like a DevKitC.
import type * as Three from "three";
import type { Board } from "@/domain/board";
import { definePalette } from "@/lib/palette";
import type { Stage3d, StageOptions, ThreeModule } from "@/ui/stage3d/stage3d";
import { toon } from "@/ui/stage3d/toon";
import type { BoardScene } from "./scene";

const colours = definePalette({
  pcb: "--pcb",
  edge: "--pcb-edge",
  gold: "--gold",
  metal: "--metal",
  plastic: "--plastic",
});

// 1 unit = 10 mm, as in the other models. Top face at y = 0, length along x.
const H = 0.16;
const PITCH = 0.254;

/** The board's size in model units: the pack's, or one long enough for its longest pin row. */
export function genericSize(board: Board): { readonly l: number; readonly w: number } {
  if (board.dimensions) return { l: board.dimensions.width / 10, w: board.dimensions.height / 10 };
  const longest = Math.max(
    ...(["L", "R"] as const).map((side) =>
      board.headers.filter((h) => h.side === side).reduce((n, h) => n + h.pins.length, 0),
    ),
  );
  return { l: Math.max(3, (longest + 4) * PITCH), w: 2.54 };
}

/** How the stage frames a board of this size. */
export function genericStage(board: Board): Omit<StageOptions, "reduce"> {
  const { l, w } = genericSize(board);
  return {
    target: { x: 0, y: 0, z: 0 },
    radius: Math.max(l, w) * 1.6,
    fitWidth: Math.max(l, w) * 1.3,
    az: 1.15,
    el: 0.8,
    fov: 30,
    spin: false,
    sway: 0.16,
    zoom: [0.55, 1.4],
    dragOn: "canvas",
    ground: { w: l * 1.35, d: w * 1.6, y: -0.5 },
  };
}

/** Pin positions along one edge: every header of that side in a row, centred, squeezed to fit. */
export function edgePins(board: Board, side: "L" | "R", length: number): number[] {
  const count = board.headers.filter((h) => h.side === side).reduce((n, h) => n + h.pins.length, 0);
  if (count === 0) return [];
  const pitch = Math.min(PITCH, (length * 0.9) / count);
  const start = -((count - 1) * pitch) / 2;
  return Array.from({ length: count }, (_, i) => start + i * pitch);
}

export function buildGenericScene(T: ThreeModule, S: Stage3d, pack: Board): BoardScene {
  const C = colours();
  const { l, w } = genericSize(pack);
  const board = new T.Group();
  S.scene.add(board);
  const mesh = (geo: Three.BufferGeometry, material: Three.Material | Three.Material[], x: number, y: number, z: number) => {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z);
    board.add(m);
    return m;
  };

  const side = toon(T, C.edge);
  const face = toon(T, C.pcb);
  mesh(new T.BoxGeometry(l, H, w), [side, side, face, face, side, side], 0, -H / 2, 0);

  // The microcontroller: a square package in the middle.
  const chip = Math.min(l, w) * 0.32;
  mesh(new T.BoxGeometry(chip, 0.12, chip), toon(T, C.plastic), 0, 0.06, 0);

  // A USB port at the -x end.
  mesh(new T.BoxGeometry(0.75, 0.3, Math.min(0.9, w * 0.4)), toon(T, C.metal), -l / 2 + 0.3, 0.15, 0);

  // Header pins along both long edges, from the pin list.
  const pin = toon(T, C.gold);
  const pinGeo = new T.BoxGeometry(0.064, 0.6, 0.064);
  const margin = Math.min(0.15, w * 0.08);
  for (const [s, z] of [
    ["L", -w / 2 + margin],
    ["R", w / 2 - margin],
  ] as const)
    for (const x of edgePins(pack, s, l)) mesh(pinGeo, pin, x, -0.2, z);

  const frame = () => {};
  S.onFrame(frame);
  // Nothing to light: this drawing has no parts of its own.
  return { highlight() {}, frame, root: board, ready: () => true };
}
