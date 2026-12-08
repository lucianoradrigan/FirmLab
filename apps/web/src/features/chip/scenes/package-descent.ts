// The descent for every chip but the ESP32-S3 (Etapa 14.4): the board's own 3D model (the one the
// board page shows), then the chip's package rises from where the chip sits on it, its lid lifts
// off and the die rises out as the floor plan of block tiles. A scene position 0-3 (a keyframe per
// layer) drives every transform, as in the ESP32-S3's descent (descent-scene.ts).
import type * as Three from "three";
import type { Board } from "@/domain/board";
import type { ChipPackage } from "@/domain/chip";
import { anchorPoint, modelOf } from "@/features/home/board3d/models";
import { definePalette } from "@/lib/palette";
import { lerp, span } from "@/lib/scroll-progress";
import type { Stage3d, StageOptions, ThreeModule } from "@/ui/stage3d/stage3d";
import { toon } from "@/ui/stage3d/toon";
import type { DescentScene } from "./descent-scene";
import { buildDieTiles } from "./die-tiles";
import type { Floorplan } from "./floorplan";
import { type PackageModel, type PieceMaterial, packageModel } from "./package-model";

/** Board, package, open, die. */
export const PACKAGE_LAYERS = ["board", "package", "open", "die"] as const;

const colours = definePalette({
  body: "--plastic",
  lead: "--metal",
  substrate: "--pcb",
  ball: "--metal",
  die: "--metal-dark",
  spreader: "--metal",
  interposer: "--gold",
  mark: "--silk-dim",
} satisfies Record<PieceMaterial, `--${string}`>);

/** Scene units per millimetre (1 unit = 10 mm, as the board models and their anchors). */
const MM = 0.1;
/** How wide the raised package is drawn, and the die's floor plan, in scene units. */
const SHOWN = 2.6;
const DIE_WIDTH = 2.4;
const RISE = 1.1;
const FRAMED_ASPECT = 1.6;

/** Where the chip sits on the board model, in scene units: its part's anchor, or the board's centre. */
export function chipAnchor(board: Board, pkg: ChipPackage): readonly [number, number, number] {
  const part = board.parts.find((p) => p.id === pkg.part);
  return part?.anchor ? anchorPoint(part.anchor) : [0, 0, 0];
}

/** The stage the board page frames the board with: the descent starts from the same view. */
export const packageStage = (board: Board): Omit<StageOptions, "reduce"> => modelOf(board).stage;

interface Shot {
  readonly at: readonly [number, number, number];
  readonly radius: number;
  readonly az: number;
  readonly el: number;
}

export function buildPackageDescent(
  T: ThreeModule,
  S: Stage3d,
  plan: Floorplan,
  pack: Board,
  pkg: ChipPackage,
  onFail: () => void,
): DescentScene {
  const C = colours();
  const stage = packageStage(pack);
  const board = modelOf(pack).build(T, S, pack, onFail);
  const [ax, ay, az] = chipAnchor(pack, pkg);
  const model: PackageModel = packageModel(pkg);
  const real = MM; // the package at its real size on the board
  const shown = SHOWN / (Math.max(model.length, model.width) || 1); // per mm, raised

  const materials = new Map<PieceMaterial, Three.Material>();
  const material = (m: PieceMaterial) => {
    const got = materials.get(m);
    if (got) return got;
    const made = toon(T, C[m]);
    materials.set(m, made);
    return made;
  };
  const chip = new T.Group();
  const lid = new T.Group();
  const top = new T.Group();
  chip.add(lid, top);
  for (const p of model.pieces) {
    const geo =
      p.shape === "ball" ? new T.SphereGeometry(p.size[0] / 2, 10, 8) : new T.BoxGeometry(p.size[0], p.size[1], p.size[2]);
    const mesh = new T.Mesh(geo, material(p.material));
    mesh.position.set(p.at[0], p.at[1], p.at[2]);
    if (p.shape === "ball" || p.material === "lead") mesh.userData.noOutline = true;
    (p.group === "lid" ? lid : p.group === "top" ? top : chip).add(mesh);
  }
  S.scene.add(chip);

  const die = buildDieTiles(T, S, plan);
  S.scene.add(die.group);

  const raised = { x: ax, y: ay + RISE, z: az };
  const home = stage.target;
  const shots: readonly Shot[] = [
    { at: [home.x, home.y, home.z], radius: stage.radius, az: stage.az ?? 1.1, el: stage.el ?? 0.8 },
    { at: [raised.x, raised.y, raised.z], radius: 6.5, az: 1.0, el: 0.55 },
    { at: [raised.x, raised.y + 0.4, raised.z], radius: 6, az: 0.85, el: 0.75 },
    { at: [raised.x, raised.y + 0.7, raised.z], radius: 5, az: 1.2, el: 1.1 },
  ];

  let target: () => number = () => 0;
  let pos = 0;
  let lifted: string | null = null;
  const look = new T.Vector3();
  const offset = new T.Vector3();
  const ray = new T.Raycaster();
  const device = new T.Vector2();

  S.onFrame((t, dt) => {
    board.frame(t);
    const goal = target();
    pos = S.reduce ? goal : pos + (goal - pos) * (1 - Math.exp(-dt * 7));
    if (Math.abs(goal - pos) < 1e-3) pos = goal;

    // Layer 1 → 2: the package leaves the board and grows to a readable size.
    const up = span(pos, 0.15, 1);
    chip.visible = pos > 0.15;
    chip.scale.setScalar(lerp(real, shown, up));
    chip.position.set(ax, lerp(ay, raised.y, up), az);
    // Layer 2 → 3: the lid lifts off and away; the top die (a SiP's) lifts a little.
    const open = span(pos, 1.15, 2);
    lid.position.set(0, open * model.top * 2.5, -open * model.width * 0.8);
    lid.visible = open < 0.98;
    top.position.set(0, open * model.top * 0.9, 0);
    // Layer 3 → 4: the die rises and its tiles extrude.
    const rise = span(pos, 2, 2.7);
    die.group.visible = open > 0.6;
    die.group.position.set(ax, lerp(raised.y + model.dieY * shown, raised.y + 0.9, rise), az);
    die.group.scale.setScalar(lerp(SHOWN * 0.4, DIE_WIDTH, rise));
    die.setRise(span(pos, 2.5, 3));
    die.lift(pos > 2.5 ? lifted : null);

    offset.set(S.camera.position.x - home.x, S.camera.position.y - home.y, S.camera.position.z - home.z);
    const r0 = offset.length() || 1;
    const dAz = Math.atan2(offset.z, offset.x) - (stage.az ?? 0);
    const dEl = Math.asin(Math.max(-1, Math.min(1, offset.y / r0))) - (stage.el ?? 0);
    const zoom = r0 / stage.radius;
    const i = Math.min(shots.length - 2, Math.floor(pos));
    const k = pos - i;
    const a = shots[i];
    const b = shots[i + 1];
    if (!a || !b) return;
    const back = Math.max(1, FRAMED_ASPECT / S.camera.aspect);
    const radius = lerp(a.radius, b.radius, k) * zoom * back;
    const azimuth = lerp(a.az, b.az, k) + dAz;
    const el = Math.min(1.45, Math.max(0.08, lerp(a.el, b.el, k) + dEl));
    look.set(lerp(a.at[0], b.at[0], k), lerp(a.at[1], b.at[1], k), lerp(a.at[2], b.at[2], k));
    S.camera.position.set(
      look.x + radius * Math.cos(el) * Math.cos(azimuth),
      look.y + radius * Math.sin(el),
      look.z + radius * Math.cos(el) * Math.sin(azimuth),
    );
    S.camera.lookAt(look);
  });

  return {
    follow(position) {
      target = position;
    },
    pick(x, y) {
      if (pos < 2.5) return null;
      ray.setFromCamera(device.set(x, y), S.camera);
      return die.pick(ray);
    },
    lift(id) {
      lifted = id;
    },
  };
}
