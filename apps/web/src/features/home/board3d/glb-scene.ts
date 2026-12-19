// A board drawn by a model file (a GLB, or a STEP the API converted). A model in the board's own
// frame (`frame: "board"`: mm, origin at the PCB's centre, its top face at y = 0, x along the board)
// is only scaled to scene units, so callouts in mm land exactly where they do on the real PCB. Any
// other model is centred and scaled to the board's size: close, but its callouts are approximate.
import type * as Three from "three";
import type { Board } from "@/domain/board";
import { createLogger, errorData } from "@/lib/logger";
import { definePalette } from "@/lib/palette";
import { OCCLUDER_LAYER, type Stage3d, type ThreeModule } from "@/ui/stage3d/stage3d";
import { genericSize } from "./generic-scene";
import { applyModelLight, lightFor, modelFile } from "./model-light";
import type { BoardScene } from "./scene";

const log = createLogger("board-glb");
const colours = definePalette({ glow: "--hotspot", fade: "--surface" });
/** How far the parts that are not lit fade towards the page's surface colour (0–1). */
const FADE = 0.7;

/** Scene units per millimetre: 1 unit = 10 mm, as in the drawn models and the anchors. */
export const UNITS_PER_MM = 0.1;

/** Place a loaded model in its holder: exactly (board frame) or fitted to the board's size. */
export function placeModel(
  T: ThreeModule,
  holder: Three.Object3D,
  model: Three.Object3D,
  pack: Board,
): void {
  holder.add(model);
  if ("frame" in pack.model3d && pack.model3d.frame === "board") {
    holder.scale.setScalar(UNITS_PER_MM);
    return;
  }
  const box = new T.Box3().setFromObject(model);
  const size = box.getSize(new T.Vector3());
  model.position.sub(box.getCenter(new T.Vector3()));
  // The longest side of the model becomes the longest side of the board.
  const { l, w } = genericSize(pack);
  holder.scale.setScalar(Math.max(l, w) / Math.max(size.x, size.y, size.z, 1e-9));
  // Its top face at y = 0, like the drawn models.
  holder.position.y = -(size.y / 2) * holder.scale.y + 0.1;
}

/** A node's name as the file wrote it (three.js strips ":" and other characters from `name`). */
export const fileName = (o: Three.Object3D): string =>
  typeof o.userData["name"] === "string" ? o.userData["name"] : o.name;

/**
 * The component meshes each callout lights, read from the model: an empty `anchor:<part>` node
 * whose extras list the component nodes (`lights: ["part:usb-c"]`, tools/board3d/glb.py).
 */
export function anchorLights(root: Three.Object3D): Map<string, Three.Mesh[]> {
  const byName = new Map<string, Three.Object3D>();
  root.traverse((o) => byName.set(fileName(o), o));
  const lights = new Map<string, Three.Mesh[]>();
  for (const [name, node] of byName) {
    if (!name.startsWith("anchor:")) continue;
    const listed: unknown = node.userData["lights"];
    const meshes: Three.Mesh[] = [];
    if (Array.isArray(listed))
      for (const n of listed) {
        const part = typeof n === "string" ? byName.get(n) : undefined;
        part?.traverse((o) => {
          if ((o as Partial<Three.Mesh>).isMesh) meshes.push(o as Three.Mesh);
        });
      }
    lights.set(name.slice("anchor:".length), meshes);
  }
  return lights;
}

/**
 * Where each callout points on a loaded model, in scene units: its `anchor:<part>` nodes. The points
 * follow the model actually shown (the CAD one, or its fallback), never another model's numbers.
 */
export function modelAnchors(T: ThreeModule, root: Three.Object3D): Map<string, Three.Vector3> {
  root.updateWorldMatrix(true, true);
  const out = new Map<string, Three.Vector3>();
  root.traverse((o) => {
    const name = fileName(o);
    if (name.startsWith("anchor:")) out.set(name.slice("anchor:".length), o.getWorldPosition(new T.Vector3()));
  });
  return out;
}

/** A mesh this flat (height / its longest side) and this wide (share of the model's plan) is a board layer. */
const LAYER_FLATNESS = 0.05;
const LAYER_SPAN = 0.25;

/**
 * What hides a point, on the occluder layer, so that a few rays stay cheap on a big CAD model:
 * - with named components (`part:<id>`), the PCB and those components; not the loose rest
 *   (`part:board`);
 * - without them (a KiCad export: copper, mask and silkscreen as board-wide meshes of tens of
 *   thousands of triangles each), plain boxes: one for the board's flat layers and one per part.
 *   Testing every ray against the real triangles took ~118 ms on the IM-V2, every 150 ms of a drag.
 * True when it marked any.
 */
export function markOccluders(T: ThreeModule, root: Three.Object3D): boolean {
  let marked = false;
  root.traverse((o) => {
    const name = fileName(o);
    if (!name.startsWith("part:") || name === "part:board") return;
    o.traverse((m) => {
      if ((m as Partial<Three.Mesh>).isMesh) {
        m.layers.enable(OCCLUDER_LAYER);
        marked = true;
      }
    });
  });
  if (marked) return true;
  root.updateWorldMatrix(true, true);
  const all = new T.Box3().setFromObject(root);
  const span = all.getSize(new T.Vector3());
  const plan = span.x * span.z;
  if (!(plan > 0)) return false;
  const meshes: Three.Mesh[] = [];
  root.traverse((o) => {
    if ((o as Partial<Three.Mesh>).isMesh) meshes.push(o as Three.Mesh);
  });
  // Stand-ins on the occluder layer only, so the camera (layer 0) never draws them: one box for the
  // board's flat layers and one per part. A part's box hides a point as well as its thousands of
  // triangles would (a connector's or a module's), and a ray tests 12 triangles instead.
  const toLocal = root.matrixWorld.clone().invert();
  const board = new T.Box3();
  const ghost = new T.MeshBasicMaterial();
  const stand = (box: Three.Box3, name: string) => {
    const local = box.clone().applyMatrix4(toLocal);
    const size = local.getSize(new T.Vector3());
    const m = new T.Mesh(new T.BoxGeometry(size.x, size.y, size.z), ghost);
    local.getCenter(m.position);
    m.layers.set(OCCLUDER_LAYER);
    m.name = name;
    root.add(m);
  };
  for (const mesh of meshes) {
    const box = new T.Box3().setFromObject(mesh);
    const s = box.getSize(new T.Vector3());
    if (s.y <= LAYER_FLATNESS * Math.max(s.x, s.z) && s.x * s.z >= LAYER_SPAN * plan) board.union(box);
    else if (!box.isEmpty()) {
      // See-through parts (glass, lenses) do not hide what is behind them.
      const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!(m?.transparent && m.opacity < 0.5)) stand(box, "occluder:part");
    }
  }
  if (!board.isEmpty()) stand(board, "occluder:board");
  return true;
}

/** Load a GLB, decoding meshopt compression (the CAD models are packed with gltfpack). */
export async function loadGlb(url: string): Promise<Three.Group> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/addons/loaders/GLTFLoader.js"),
    import("three/addons/libs/meshopt_decoder.module.js"),
  ]);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return (await loader.loadAsync(url)).scene;
}

export function buildGlbScene(
  T: ThreeModule,
  S: Stage3d,
  pack: Board,
  onFail: () => void,
  onAnchors: (anchors: ReadonlyMap<string, Three.Vector3>) => void = () => {},
): BoardScene {
  // Etapa 20.7: in basic quality, the board's light model when it has one.
  const src = "src" in pack.model3d ? modelFile(pack.model3d, lightFor(S)) : null;
  const fallback = "fallback" in pack.model3d ? pack.model3d.fallback : undefined;
  const holder = new T.Group();
  S.scene.add(holder);
  let loaded = false;
  let lights = new Map<string, Three.Mesh[]>();
  // A lit part wears its callout's colour and the rest of the board fades, so a small chip stands
  // out on a crowded PCB. Each changed mesh wears a copy; the original comes back when it goes dark.
  const worn = new Map<Three.Mesh, Three.Material | Three.Material[]>();
  let want: string | null = null;
  const wear = (mesh: Three.Mesh, change: (m: Three.Material) => void) => {
    worn.set(mesh, mesh.material);
    const copy = (m: Three.Material) => {
      const c = m.clone();
      change(c);
      return c;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
  };
  const light = (part: string | null) => {
    want = part;
    for (const [mesh, material] of worn) {
      const changed = mesh.material;
      (Array.isArray(changed) ? changed : [changed]).forEach((m) => m.dispose());
      mesh.material = material;
    }
    worn.clear();
    const lit = new Set((part && lights.get(part)) || []);
    if (!lit.size) return;
    const glow = new T.Color(colours().glow);
    const faded = new T.Color(colours().fade);
    holder.traverse((o) => {
      const mesh = o as Partial<Three.Mesh>;
      // The occlusion stand-ins are never drawn: nothing to light or fade.
      if (!mesh.isMesh || o.name.startsWith("occluder:")) return;
      if (lit.has(o as Three.Mesh))
        wear(o as Three.Mesh, (c) => {
          if ("color" in c && c.color instanceof T.Color) c.color.copy(glow);
          if ("emissive" in c && c.emissive instanceof T.Color) c.emissive.copy(glow);
          if ("emissiveIntensity" in c) c.emissiveIntensity = 0.6;
        });
      else
        wear(o as Three.Mesh, (c) => {
          if ("color" in c && c.color instanceof T.Color) c.color.lerp(faded, FADE);
        });
    });
  };
  if (src)
    loadGlb(src)
      .catch((error: unknown) => {
        if (!fallback) throw error;
        // The detailed model did not load: the lighter one, with its own anchors, stands in.
        log.warn("board model failed, using its fallback", { board: pack.id, src, fallback, ...errorData(error) });
        return loadGlb(fallback);
      })
      .then((model) => {
        // The explorer was closed or switched to another board while this loaded: drop it, so a
        // late model never lands on the next board's stage.
        if (S.disposed) return;
        placeModel(T, holder, model, pack);
        applyModelLight(S);
        S.occludeWith(holder, markOccluders(T, model));
        lights = anchorLights(model);
        const anchors = modelAnchors(T, holder);
        if (anchors.size) onAnchors(anchors);
        loaded = true;
        light(want);
      })
      .catch((error: unknown) => {
        if (S.disposed) return;
        log.error("board model failed to load", { board: pack.id, src, ...errorData(error) });
        onFail();
      });
  const frame = () => {};
  S.onFrame(frame);
  return { highlight: light, frame, root: holder, ready: () => loaded };
}
