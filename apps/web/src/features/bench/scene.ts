import { disposeStage } from "@/ui/stage3d/webgl";
import type * as Three from "three";
import type { BenchCtx } from "@/domain/bench/connect";
import { type Footprint, itemOrigin, legSpots, type V3 } from "@/domain/bench/geometry";
import type { Bench, BenchEnd, BenchItem, WireColor } from "@/domain/bench/model";
import { BAND_HEX, bandsOf } from "@/domain/bench/bands";
import { NO_LIVE, type SceneLive, type ShaftLive } from "@/domain/parts/scene-live";
import { fileName, loadGlb } from "@/features/home/board3d/glb-scene";

// Etapa 28B.3–28B.4: the bench in 3D, without React. The board and a breadboard on a table, the
// parts from the 28A models, wires as curved tubes with a pin at each end, and what the simulation
// does (LEDs glow, the servo turns, the buzzer shakes, the LCD shows its text). It draws only when
// something changed (a still bench costs nothing) and answers what is under the pointer.
// Everything is in millimetres; the 28A models are in metres and are scaled by 1000.

export type ThreeModule = typeof Three;

export type Pick =
  | { readonly kind: "hole"; readonly hole: string; readonly at: V3 }
  | { readonly kind: "board"; readonly pin: string; readonly at: V3 }
  | { readonly kind: "leg"; readonly item: string; readonly pin: string; readonly at: V3 }
  | { readonly kind: "item"; readonly item: string; readonly at: V3; readonly control?: "cap" | "knob" | "key" | "object" | "switch"; readonly key?: number }
  | { readonly kind: "wire"; readonly wire: string; readonly at: V3 }
  | { readonly kind: "table"; readonly at: V3 };

export interface SceneData {
  readonly bench: Bench;
  readonly ctx: BenchCtx;
  readonly boardSpots: ReadonlyMap<string, V3>;
  readonly boardUrl: string | null;
  readonly boardSize: readonly [number, number];
  readonly boardAt: V3;
  readonly breadboardUrl: string | null;
  readonly jumperUrl: string | null;
  /** A model's URL (null: a stand-in, drawn here). */
  modelUrl(item: BenchItem): string | null;
  /** A model's own facts the scene needs (keys of the keypad, the HC-SR04's front). */
  extras(item: BenchItem): Readonly<Record<string, unknown>>;
  /** A short label for a stand-in. */
  label(item: BenchItem): string;
}

export { NO_LIVE, type SceneLive } from "@/domain/parts/scene-live";

export interface Overlay {
  readonly holes: readonly string[];
  /** Wires and items lit as one net (hover). */
  readonly wires: readonly string[];
  readonly items: readonly string[];
  readonly selected: string | null;
  /** The part being dragged: where it would go and whether it fits. */
  readonly preview: { readonly item: BenchItem; readonly ok: boolean; readonly legs: readonly { at: V3; hole: string | null }[] } | null;
  /** The first end of a wire being drawn. */
  readonly pending: V3 | null;
  /** A guided step's ghost: what to place and wire. */
  readonly ghost: Bench | null;
}

export const NO_OVERLAY: Overlay = { holes: [], wires: [], items: [], selected: null, preview: null, pending: null, ghost: null };

export const WIRE_HEX: Readonly<Record<WireColor, number>> = {
  red: 0xd7263d,
  black: 0x222222,
  yellow: 0xf2c200,
  green: 0x1f9d55,
  blue: 0x1e6fd9,
  orange: 0xf07c1b,
  purple: 0x8e44ad,
  white: 0xeeeeee,
};

export type CameraView = "iso" | "top" | "front" | "fit";
const VIEWS: Readonly<Record<Exclude<CameraView, "fit">, { az: number; el: number }>> = {
  iso: { az: 0.5, el: 0.85 },
  top: { az: 0, el: 1.55 },
  front: { az: 0, el: 0.32 },
};

interface Built {
  readonly key: string;
  readonly group: Three.Group;
  emit: Three.MeshStandardMaterial[];
  /** The same, by its name: a strip's LEDs, a driver's lights. */
  emitBy: Map<string, Three.MeshStandardMaterial[]>;
  /** Línea T, T2.4: a shaft that turns, its blur when it turns too fast to be seen, and its speed. */
  shaft: { angle: number; blur: Three.Mesh; tag: Three.Sprite } | null;
  halo: Three.Sprite | null;
  anim: Map<string, { node: Three.Object3D; base: Three.Vector3 | Three.Euler; axis: "x" | "y" | "z"; min: number; max: number; unit: string }>;
  screen: { tex: Three.CanvasTexture; ctx: CanvasRenderingContext2D; text: string; oled: boolean } | null;
  horn: { now: number; target: number } | null;
  object: Three.Group | null;
  lamp: Three.Group | null;
}

const glbCache = new Map<string, Promise<Three.Group>>();
const loadOnce = (url: string) => {
  let p = glbCache.get(url);
  if (!p) {
    p = loadGlb(url);
    glbCache.set(url, p);
    p.catch(() => glbCache.delete(url));
  }
  return p;
};

const SERVO_DEG_PER_S = 600; // a hobby servo: about 0.1 s per 60°
/** The object in front of the ultrasonic sensor is drawn closer than it is: 1 mm on the table per cm measured. */
const OBJECT_MM_PER_CM = 1;
/** The ruler in front of the ultrasonic sensor: 0 to 200 cm. */
const RULER_CM = 200;
const group = (b: Built) => b.group;

export class BenchScene {
  readonly renderer: Three.WebGLRenderer;
  readonly scene: Three.Scene;
  readonly camera: Three.PerspectiveCamera;
  /** Frames drawn (for the FPS watch). */
  frames = 0;
  #T: ThreeModule;
  #canvas: HTMLCanvasElement;
  #data: SceneData | null = null;
  #live: SceneLive = NO_LIVE;
  #overlay: Overlay = NO_OVERLAY;
  #items = new Map<string, Built>();
  #itemsRoot: Three.Group;
  #wiresRoot: Three.Group;
  #ghostRoot: Three.Group;
  #overlayRoot: Three.Group;
  #board: Three.Group;
  #breadboard: Three.Group;
  #jumper: Three.Group | null = null;
  #ray: Three.Raycaster;
  #dirty = true;
  #raf = 0;
  #disposed = false;
  #target: Three.Vector3;
  #view = { az: VIEWS.iso.az, el: VIEWS.iso.el, radius: 420 };
  #goal = { az: VIEWS.iso.az, el: VIEWS.iso.el, radius: 420, tx: -25, ty: 0, tz: 10 };
  #last = 0;
  #reduce: boolean;
  #glow: Three.CanvasTexture;
  #ro: ResizeObserver;
  #onFrame: (waitMs: number) => void;
  /** When the pending frame was asked for: its wait tells whether the machine keeps up. */
  #asked = 0;
  #pickMeshes: Three.Object3D[] = [];
  #wireKey = "";
  #ghostKey = "";
  #note: Three.CanvasTexture;
  #ledMat = new Map<string, Three.Material>();

  constructor(T: ThreeModule, canvas: HTMLCanvasElement, opts: { readonly quality: "basic" | "high"; readonly reduce: boolean; readonly onFrame?: (waitMs: number) => void }) {
    this.#T = T;
    this.#canvas = canvas;
    this.#reduce = opts.reduce;
    this.#onFrame = opts.onFrame ?? (() => {});
    const high = opts.quality === "high";
    this.renderer = new T.WebGLRenderer({ canvas, antialias: high, alpha: false, powerPreference: high ? "high-performance" : "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 2 : 1));
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.scene = new T.Scene();
    this.scene.background = new T.Color(0xe9edf2);
    this.camera = new T.PerspectiveCamera(32, 1, 5, 5000);
    this.#target = new T.Vector3(-25, 0, 10);
    this.#ray = new T.Raycaster();
    this.scene.add(new T.HemisphereLight(0xffffff, 0x8a94a6, 2.2));
    const sun = new T.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-150, 400, 260);
    this.scene.add(sun);
    // The table, and one soft contact shadow under the breadboard and the board (no shadow maps).
    const table = new T.Mesh(new T.PlaneGeometry(900, 520), new T.MeshLambertMaterial({ color: 0xd9cbb4 }));
    table.rotation.x = -Math.PI / 2;
    table.position.set(-40, -0.05, 40);
    table.userData["pick"] = "table";
    this.scene.add(table);
    this.#pickMeshes.push(table);
    const shadow = new T.Mesh(new T.PlaneGeometry(380, 110), new T.MeshBasicMaterial({ map: this.#shadowTexture(), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(-48, 0.02, 0);
    this.scene.add(shadow);
    this.#glow = this.#glowTexture();
    this.#note = this.#noteTexture();
    this.#board = new T.Group();
    this.#breadboard = new T.Group();
    this.#itemsRoot = new T.Group();
    this.#wiresRoot = new T.Group();
    this.#ghostRoot = new T.Group();
    this.#overlayRoot = new T.Group();
    this.scene.add(this.#board, this.#breadboard, this.#itemsRoot, this.#wiresRoot, this.#ghostRoot, this.#overlayRoot);
    this.#ro = new ResizeObserver(() => this.#resize());
    this.#ro.observe(canvas);
    this.#resize();
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  // ---- drawing on demand ------------------------------------------------------------------------

  invalidate(): void {
    this.#dirty = true;
    if (!this.#raf && !this.#disposed) {
      this.#asked = performance.now();
      this.#raf = requestAnimationFrame((t) => this.#frame(t));
    }
  }

  #frame(t: number): void {
    this.#raf = 0;
    if (this.#disposed) return;
    const dt = this.#last ? Math.min(0.1, (t - this.#last) / 1000) : 0.016;
    this.#last = t;
    const moving = this.#step(dt);
    if (this.#dirty || moving) {
      this.#dirty = false;
      this.renderer.render(this.scene, this.camera);
      this.frames++;
      this.#onFrame(this.#asked ? performance.now() - this.#asked : 0);
    }
    if (moving) {
      this.#asked = performance.now();
      this.#raf = requestAnimationFrame((n) => this.#frame(n));
    } else {
      this.#last = 0;
      this.#asked = 0;
    }
  }

  /** Ease the camera and the moving parts; true while anything still moves. */
  #step(dt: number): boolean {
    let moving = false;
    const k = this.#reduce ? 1 : 1 - Math.exp(-dt * 12);
    const v = this.#view;
    const g = this.#goal;
    for (const key of ["az", "el", "radius"] as const) {
      const d = g[key] - v[key];
      if (Math.abs(d) > (key === "radius" ? 0.05 : 0.0005)) {
        v[key] += d * k;
        moving = true;
      } else v[key] = g[key];
    }
    const tg = this.#target;
    const dx = g.tx - tg.x;
    const dy = g.ty - tg.y;
    const dz = g.tz - tg.z;
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 0.02) {
      tg.set(tg.x + dx * k, tg.y + dy * k, tg.z + dz * k);
      moving = true;
    } else tg.set(g.tx, g.ty, g.tz);
    this.#place();
    for (const [, b] of this.#items) {
      if (b.horn) {
        const d = b.horn.target - b.horn.now;
        if (Math.abs(d) > 0.05) {
          const stepDeg = Math.sign(d) * Math.min(Math.abs(d), SERVO_DEG_PER_S * (this.#reduce ? 10 : dt));
          b.horn.now += stepDeg;
          this.#setAnim(b, "horn", b.horn.now);
          moving = true;
        }
      }
    }
    // The buzzer shakes while it sounds (a few hundredths of a millimetre, seen as a tremble).
    for (const id of this.#live.buzzing) {
      const b = this.#items.get(id);
      if (!b || this.#reduce) continue;
      b.group.position.x = (b.group.userData["x"] as number) + Math.sin(performance.now() / 9) * 0.18;
      moving = true;
    }
    return moving;
  }

  #place(): void {
    const v = this.#view;
    const c = Math.cos(v.el);
    this.camera.position.set(this.#target.x + v.radius * c * Math.sin(v.az), this.#target.y + v.radius * Math.sin(v.el), this.#target.z + v.radius * c * Math.cos(v.az));
    this.camera.lookAt(this.#target);
  }

  #resize(): void {
    const w = this.#canvas.clientWidth || 1;
    const h = this.#canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  // ---- camera ------------------------------------------------------------------------------------

  /** The bench's extent (mm): the board, the breadboard and what lies on the table. */
  #extent(): { x0: number; x1: number; z0: number; z1: number } {
    const d = this.#data;
    let x0 = -170;
    let x1 = 86;
    const z0 = -32;
    let z1 = 32;
    if (d) {
      for (const item of d.bench.items) {
        if (!("table" in item.at)) continue;
        const fp = d.ctx.footprint(item);
        const half = fp ? Math.max(fp.size[0], fp.size[2]) / 2 : 20;
        x0 = Math.min(x0, item.at.table[0] - half);
        x1 = Math.max(x1, item.at.table[0] + half);
        z1 = Math.max(z1, item.at.table[1] + half);
      }
    }
    // the object in front of an ultrasonic sensor, where it stands now
    for (const [, b] of this.#items) if (b.object) z1 = Math.max(z1, b.object.position.z + 30);
    return { x0, x1, z0, z1 };
  }

  view(which: CameraView): void {
    const e = this.#extent();
    const w = e.x1 - e.x0;
    const d = e.z1 - e.z0;
    const fovV = (this.camera.fov * Math.PI) / 180;
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * this.camera.aspect);
    const fit = Math.max(w / 2 / Math.tan(fovH / 2), d / 2 / Math.tan(fovV / 2)) * (which === "iso" ? 0.92 : 1.08) + 20;
    const preset = which === "fit" ? { az: this.#goal.az, el: this.#goal.el } : VIEWS[which];
    this.#goal = { ...preset, radius: Math.max(120, fit), tx: (e.x0 + e.x1) / 2, ty: 0, tz: (e.z0 + e.z1) / 2 };
    this.invalidate();
  }

  orbit(dx: number, dy: number): void {
    this.#goal.az -= dx * 0.008;
    this.#goal.el = Math.max(0.12, Math.min(1.56, this.#goal.el + dy * 0.006));
    if (this.#reduce) Object.assign(this.#view, { az: this.#goal.az, el: this.#goal.el });
    this.invalidate();
  }

  zoom(factor: number): void {
    this.#goal.radius = Math.max(60, Math.min(1400, this.#goal.radius * factor));
    this.invalidate();
  }

  focus(at: V3): void {
    this.#goal = { ...this.#goal, tx: at[0], ty: at[1], tz: at[2], radius: Math.max(90, this.#goal.radius * 0.6) };
    this.invalidate();
  }

  // ---- what is under the pointer ----------------------------------------------------------------

  #ndc(clientX: number, clientY: number): Three.Vector2 {
    const r = this.#canvas.getBoundingClientRect();
    return new this.#T.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }

  /** Where the pointer meets a level (mm). */
  planeAt(clientX: number, clientY: number, y: number): V3 | null {
    const T = this.#T;
    this.#ray.setFromCamera(this.#ndc(clientX, clientY), this.camera);
    const p = new T.Vector3();
    const hit = this.#ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), p);
    return hit ? [p.x, p.y, p.z] : null;
  }

  pick(clientX: number, clientY: number): Pick | null {
    const d = this.#data;
    if (!d) return null;
    this.#ray.setFromCamera(this.#ndc(clientX, clientY), this.camera);
    const hits = this.#ray.intersectObjects([...this.#pickMeshes, this.#itemsRoot, this.#wiresRoot], true);
    const grid = d.ctx.grid;
    for (const h of hits) {
      let o: Three.Object3D | null = h.object;
      while (o && o.userData["pick"] === undefined) o = o.parent;
      if (!o) continue;
      const tag = o.userData["pick"] as string;
      const at: V3 = [h.point.x, h.point.y, h.point.z];
      if (tag === "wire") return { kind: "wire", wire: o.userData["wire"] as string, at };
      if (tag === "item") {
        const item = o.userData["item"] as string;
        // a leg's tip, for a wire to a part on the table
        const built = d.bench.items.find((i) => i.id === item);
        const fp = built ? d.ctx.footprint(built) : null;
        if (built && fp && "table" in built.at) {
          const near = legSpots(built, fp, grid)
            .map((s) => ({ s, dist: Math.hypot(s.at[0] - at[0], s.at[1] - at[1], s.at[2] - at[2]) }))
            .sort((a, b) => a.dist - b.dist)[0];
          if (near && near.dist < 3.2) return { kind: "leg", item, pin: near.s.name, at: near.s.at };
        }
        let c: Three.Object3D | null = h.object;
        while (c && c !== o) {
          const n = fileName(c);
          if (n === "anim:cap") return { kind: "item", item, at, control: "cap" };
          if (n === "anim:switch") return { kind: "item", item, at, control: "switch" };
          if (n === "anim:knob") return { kind: "item", item, at, control: "knob" };
          c = c.parent;
        }
        if (built && fp && /keypad/.test(fp.model)) {
          const key = this.#keyAt(built, d, at);
          if (key !== null) return { kind: "item", item, at, control: "key", key };
        }
        return { kind: "item", item, at };
      }
      if (tag === "object") return { kind: "item", item: o.userData["item"] as string, at, control: "object" };
      if (tag === "breadboard" || tag === "board" || tag === "table") break;
    }
    // A hole of the breadboard, or a pin of the board, from where the pointer meets their tops.
    const top = this.planeAt(clientX, clientY, grid.top);
    if (top) {
      let best: string | null = null;
      let bestD = 1.6 ** 2;
      for (const [name, [x, z]] of grid.holes) {
        const dd = (x - top[0]) ** 2 + (z - top[2]) ** 2;
        if (dd < bestD) {
          bestD = dd;
          best = name;
        }
      }
      if (best) {
        const [x, z] = grid.holes.get(best)!;
        return { kind: "hole", hole: best, at: [x, grid.top, z] };
      }
    }
    const pinY = [...d.boardSpots.values()][0]?.[1] ?? 10;
    const onBoard = this.planeAt(clientX, clientY, pinY);
    if (onBoard) {
      let best: string | null = null;
      let bestD = 1.8 ** 2;
      for (const [id, [x, , z]] of d.boardSpots) {
        if (!d.ctx.boardPins.some((p) => p.id === id && p.kind !== "other")) continue;
        const dd = (x - onBoard[0]) ** 2 + (z - onBoard[2]) ** 2;
        if (dd < bestD) {
          bestD = dd;
          best = id;
        }
      }
      if (best) return { kind: "board", pin: best, at: d.boardSpots.get(best)! };
    }
    const floor = this.planeAt(clientX, clientY, 0);
    return floor ? { kind: "table", at: floor } : null;
  }

  #keyAt(item: BenchItem, d: SceneData, at: V3): number | null {
    const keys = d.extras(item)["teclas"] as { x: number; z: number; ancho: number; alto: number }[] | undefined;
    const fp = d.ctx.footprint(item);
    if (!keys || !fp) return null;
    const { origin } = itemOrigin(item, fp, d.ctx.grid);
    const lx = at[0] - origin[0];
    const lz = at[2] - origin[2];
    const r = ((item.rot % 4) + 4) % 4;
    const [x, z] = r === 0 ? [lx, lz] : r === 1 ? [-lz, lx] : r === 2 ? [-lx, -lz] : [lz, -lx];
    const i = keys.findIndex((k) => Math.abs(x - k.x * 1000) <= (k.ancho * 1000) / 2 + 1 && Math.abs(z - k.z * 1000) <= (k.alto * 1000) / 2 + 1);
    return i >= 0 ? i : null;
  }

  // ---- the bench --------------------------------------------------------------------------------

  setData(data: SceneData): void {
    const first = this.#data === null;
    const prev = this.#data;
    this.#data = data;
    if (first || prev?.boardUrl !== data.boardUrl) this.#loadBoard(data);
    if (first || prev?.breadboardUrl !== data.breadboardUrl) this.#loadBreadboard(data);
    if (first && data.jumperUrl)
      void loadOnce(data.jumperUrl)
        .then((g) => {
          if (this.#disposed) return;
          this.#jumper = g;
          this.#wireKey = "";
          this.#buildWires();
        })
        .catch(() => {});
    const seen = new Set<string>();
    let built = 0;
    for (const item of data.bench.items) {
      const fp = data.ctx.footprint(item);
      if (!fp) continue;
      seen.add(item.id);
      const key = `${fp.model}|${data.modelUrl(item) ?? ""}|${JSON.stringify(item.at)}|${item.rot}|${item.ohms ?? ""}`;
      const had = this.#items.get(item.id);
      if (had?.key === key) continue;
      if (had) this.#drop(item.id);
      this.#build(item, fp, key, data);
      built += 1;
    }
    for (const id of [...this.#items.keys()]) if (!seen.has(id)) this.#drop(id);
    this.#buildWires();
    this.#buildGhost();
    this.#applyLive();
    if (first) this.view("iso");
    else if (built > 1) this.view("fit"); // «Build it for me»: everything it put in sight
    this.invalidate();
  }

  #drop(id: string): void {
    const b = this.#items.get(id);
    if (!b) return;
    this.#itemsRoot.remove(b.group);
    if (b.object) this.#itemsRoot.remove(b.object);
    if (b.lamp) this.#itemsRoot.remove(b.lamp);
    b.screen?.tex.dispose();
    this.#items.delete(id);
  }

  #loadBoard(d: SceneData): void {
    const T = this.#T;
    this.#board.clear();
    this.#board.position.set(d.boardAt[0], d.boardAt[1], d.boardAt[2]);
    this.#board.userData["pick"] = "board";
    const slab = () => {
      const pcb = new T.Mesh(new T.BoxGeometry(d.boardSize[0], 1.6, d.boardSize[1]), new T.MeshLambertMaterial({ color: 0x1b6f8f }));
      pcb.position.y = -0.8;
      this.#board.add(pcb);
      // its headers, so the pins read
      for (const [, at] of d.boardSpots) {
        const h = new T.Mesh(new T.BoxGeometry(2.5, 8.5, 2.5), new T.MeshLambertMaterial({ color: 0x1a1a1a }));
        h.position.set(at[0] - d.boardAt[0], at[1] - d.boardAt[1] - 4.25, at[2] - d.boardAt[2]);
        this.#board.add(h);
      }
      this.invalidate();
    };
    if (!d.boardUrl) return slab();
    loadOnce(d.boardUrl)
      .then((g) => {
        if (this.#disposed) return;
        this.#board.add(g.clone(true));
        this.invalidate();
      })
      .catch(slab);
  }

  #loadBreadboard(d: SceneData): void {
    const T = this.#T;
    this.#breadboard.clear();
    this.#breadboard.userData["pick"] = "breadboard";
    const flat = () => {
      const g = d.ctx.grid;
      const xs = [...g.holes.values()].map((h) => h[0]);
      const zs = [...g.holes.values()].map((h) => h[1]);
      const box = new T.Mesh(new T.BoxGeometry(Math.max(...xs) - Math.min(...xs) + 8, g.top, Math.max(...zs) - Math.min(...zs) + 8), new T.MeshLambertMaterial({ color: 0xf4f4f0 }));
      box.position.y = g.top / 2;
      this.#breadboard.add(box);
      this.invalidate();
    };
    if (!d.breadboardUrl) return flat();
    loadOnce(d.breadboardUrl)
      .then((g) => {
        if (this.#disposed) return;
        const c = g.clone(true);
        c.scale.setScalar(1000);
        this.#breadboard.add(c);
        this.#pickMeshes.push(this.#breadboard);
        this.invalidate();
      })
      .catch(flat);
  }

  #build(item: BenchItem, fp: Footprint, key: string, d: SceneData): void {
    const T = this.#T;
    const group = new T.Group();
    const { origin } = itemOrigin(item, fp, d.ctx.grid);
    group.position.set(origin[0], origin[1], origin[2]);
    group.userData["x"] = origin[0];
    group.rotation.y = (item.rot * Math.PI) / 2;
    group.userData["pick"] = "item";
    group.userData["item"] = item.id;
    this.#itemsRoot.add(group);
    const built: Built = { key, group, emit: [], emitBy: new Map(), shaft: null, halo: null, anim: new Map(), screen: null, horn: null, object: null, lamp: null };
    this.#items.set(item.id, built);
    const url = d.modelUrl(item);
    if (!url) {
      this.#standIn(group, fp, d.label(item));
      return;
    }
    loadOnce(url)
      .then((g) => {
        if (this.#disposed || this.#items.get(item.id) !== built) return;
        const c = g.clone(true);
        c.scale.setScalar(1000);
        group.add(c);
        const bands = item.ohms !== undefined ? bandsOf(item.ohms) : null;
        c.traverse((o) => {
          const name = fileName(o);
          // Etapa 28.1.2: the bands of this value, painted on the model's band meshes
          const band = /^banda:([1-4])$/.exec(name);
          if (band && bands) {
            const mesh = o as Three.Mesh;
            if (mesh.isMesh) {
              const m = (mesh.material as Three.MeshStandardMaterial).clone();
              m.color.set(BAND_HEX[bands[Number(band[1]) - 1]!]);
              const metal = bands[Number(band[1]) - 1] === "gold" || bands[Number(band[1]) - 1] === "silver";
              m.metalness = metal ? 0.7 : 0;
              m.roughness = metal ? 0.35 : 0.6;
              mesh.material = m;
            }
          }
          if (name.startsWith("emit:")) {
            const first = built.emit.length;
            const mesh = o as Three.Mesh;
            if (mesh.isMesh) {
              const m = (mesh.material as Three.MeshStandardMaterial).clone();
              mesh.material = m;
              built.emit.push(m);
            }
            o.traverse((k) => {
              const km = k as Three.Mesh;
              if (km.isMesh && km !== mesh) {
                const m = (km.material as Three.MeshStandardMaterial).clone();
                km.material = m;
                built.emit.push(m);
              }
            });
            built.emitBy.set(name.slice(5), built.emit.slice(first));
          }
          if (name.startsWith("anim:")) {
            const ex = o.userData as { eje?: string; min?: number; max?: number; unidad?: string };
            const axis = (ex.eje === "x" || ex.eje === "z" ? ex.eje : "y") as "x" | "y" | "z";
            const unit = ex.unidad ?? "grados";
            built.anim.set(name.slice(5), { node: o, base: unit === "m" ? o.position.clone() : o.rotation.clone(), axis, min: ex.min ?? 0, max: ex.max ?? 0, unit });
          }
          if (name.startsWith("screen:")) {
            const mesh = o as Three.Mesh;
            if (mesh.isMesh) {
              const canvas = document.createElement("canvas");
              // The LCD's glass is 4:1; the others (an OLED, a colour screen) start dark, as they are.
              const lcd = name === "screen:lcd";
              canvas.width = lcd ? 512 : 256;
              canvas.height = 128;
              const ctx = canvas.getContext("2d");
              if (ctx) {
                const tex = new T.CanvasTexture(canvas);
                tex.colorSpace = T.SRGBColorSpace;
                tex.flipY = false;
                mesh.material = new T.MeshBasicMaterial({ map: tex });
                built.screen = { tex, ctx, text: "\u0000", oled: !lcd };
              }
            }
          }
        });
        if (built.anim.has("horn")) built.horn = { now: 90, target: 90 };
        if (built.anim.has("shaft")) built.shaft = this.#shaftOf(group, built.anim.get("shaft")!.node);
        // One light, one halo: a strip's or a driver's many would hide the part.
        if (built.emitBy.size === 1 && fp.breadboard) {
          const halo = new T.Sprite(new T.SpriteMaterial({ map: this.#glow, transparent: true, depthWrite: false, opacity: 0, blending: T.AdditiveBlending }));
          halo.scale.set(16, 16, 1);
          const box = new T.Box3().setFromObject(c);
          halo.position.set(0, (box.max.y - group.position.y) * 0.85, 0);
          halo.visible = false;
          group.add(halo);
          built.halo = halo;
        }
        this.#extrasFor(item, fp, built, d);
        this.#applyLive();
        this.invalidate();
      })
      .catch(() => {
        if (!this.#disposed && this.#items.get(item.id) === built) this.#standIn(group, fp, d.label(item));
      });
  }

  /** What a turning shaft needs beside its model: a disc for when it is a blur, and its speed. */
  #shaftOf(group: Three.Group, node: Three.Object3D): NonNullable<Built["shaft"]> {
    const T = this.#T;
    group.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(node);
    const at = group.worldToLocal(node.getWorldPosition(new T.Vector3()));
    const r = Math.max(6, (box.max.x - box.min.x) / 2, (box.max.z - box.min.z) / 2);
    const top = box.max.y - group.position.y;
    const blur = new T.Mesh(new T.RingGeometry(r * 0.25, r * 0.7, 36), new T.MeshBasicMaterial({ color: 0xd22a20, transparent: true, opacity: 0.35, side: T.DoubleSide, depthWrite: false }));
    blur.rotation.x = -Math.PI / 2;
    blur.position.set(at.x, top + 0.4, at.z);
    blur.visible = false;
    blur.raycast = () => {};
    const tag = this.#textSprite("0 rpm");
    tag.position.set(at.x, top + 16, at.z);
    tag.visible = false;
    group.add(blur, tag);
    return { angle: 0, blur, tag };
  }

  /** The things that stand by a part: the object in front of an ultrasonic sensor, a lamp over a light sensor. */
  #extrasFor(item: BenchItem, fp: Footprint, built: Built, d: SceneData): void {
    const T = this.#T;
    if (/hc-sr04/.test(fp.model)) {
      const obj = new T.Group();
      const hand = new T.Mesh(new T.BoxGeometry(40, 50, 8), new T.MeshLambertMaterial({ color: 0xf0b48a }));
      hand.position.y = 25;
      obj.add(hand);
      obj.userData["pick"] = "object";
      obj.userData["item"] = item.id;
      obj.userData["front"] = Number((d.extras(item)["frente_z"] as number | undefined) ?? 0.0128) * 1000;
      // Etapa 28.1.2: what the sensor measures, over the object, and a ruler on the table (the object
      // is drawn closer than it is: the ruler's numbers are the measured centimetres)
      const label = this.#textSprite("100 cm");
      label.position.y = 66;
      obj.add(label);
      obj.userData["label"] = label;
      this.#itemsRoot.add(obj);
      built.object = obj;
      const ruler = this.#ruler();
      ruler.position.set(30, 0.3 - group(built).position.y, Number(obj.userData["front"]) + (RULER_CM * OBJECT_MM_PER_CM) / 2);
      built.group.add(ruler);
    }
    if (fp.model === "ldr") {
      const lamp = new T.Group();
      const bulb = new T.Mesh(new T.SphereGeometry(5, 12, 8), new T.MeshStandardMaterial({ color: 0xfff6d5, emissive: 0xffe9a0, emissiveIntensity: 0.5 }));
      const shade = new T.Mesh(new T.ConeGeometry(9, 9, 16, 1, true), new T.MeshLambertMaterial({ color: 0x4a5568, side: T.DoubleSide }));
      shade.position.y = 3;
      const halo = new T.Sprite(new T.SpriteMaterial({ map: this.#glow, transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: 0xffe9a0 }));
      halo.scale.set(40, 40, 1);
      lamp.add(bulb, shade, halo);
      lamp.position.copy(built.group.position).add(new T.Vector3(0, 45, 0));
      lamp.userData["bulb"] = bulb;
      lamp.userData["halo"] = halo;
      this.#itemsRoot.add(lamp);
      built.lamp = lamp;
    }
  }

  #standIn(group: Three.Group, fp: Footprint, label: string): void {
    const T = this.#T;
    const [w, , dd] = fp.size;
    const legY = Math.min(...fp.pins.map((p) => p.at[1]), 0);
    const body = new T.Mesh(new T.BoxGeometry(w, 1.6, dd), new T.MeshLambertMaterial({ color: 0x2f6f4f }));
    body.position.y = -legY + 0.8;
    group.add(body);
    const gold = new T.MeshLambertMaterial({ color: 0xc9a227 });
    for (const p of fp.pins) {
      const leg = new T.Mesh(new T.BoxGeometry(0.6, -legY, 0.6), gold);
      leg.position.set(p.at[0], p.at[1] / 2, p.at[2]);
      group.add(leg);
    }
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#2f6f4f";
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 30px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label.slice(0, 16), 128, 32);
      const tex = new T.CanvasTexture(c);
      tex.colorSpace = T.SRGBColorSpace;
      const top = new T.Mesh(new T.PlaneGeometry(w * 0.9, Math.min(dd * 0.8, w * 0.25)), new T.MeshBasicMaterial({ map: tex }));
      top.rotation.x = -Math.PI / 2;
      top.position.y = -legY + 1.65;
      group.add(top);
    }
    this.invalidate();
  }

  /** A wire end on the bench (mm). */
  endAt(e: BenchEnd): V3 | null {
    const d = this.#data;
    if (!d) return null;
    if ("hole" in e) {
      const h = d.ctx.grid.holes.get(e.hole);
      return h ? [h[0], d.ctx.grid.top, h[1]] : null;
    }
    if ("board" in e) return d.boardSpots.get(e.board) ?? null;
    const item = d.bench.items.find((i) => i.id === e.item);
    const fp = item ? d.ctx.footprint(item) : null;
    if (!item || !fp) return null;
    return legSpots(item, fp, d.ctx.grid).find((s) => s.name === e.pin)?.at ?? null;
  }

  #curve(a: V3, b: V3, lift: number): Three.CatmullRomCurve3 {
    const T = this.#T;
    const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const up = Math.min(40, 8 + dist * 0.22);
    const pa = new T.Vector3(a[0], a[1] + lift, a[2]);
    const pb = new T.Vector3(b[0], b[1] + lift, b[2]);
    const mid = pa.clone().lerp(pb, 0.5);
    mid.y = Math.max(pa.y, pb.y) + up;
    return new T.CatmullRomCurve3([pa, new T.Vector3(pa.x, pa.y + up * 0.45, pa.z), mid, new T.Vector3(pb.x, pb.y + up * 0.45, pb.z), pb], false, "catmullrom", 0.4);
  }

  #buildWires(): void {
    const d = this.#data;
    if (!d) return;
    const key = JSON.stringify([d.bench.wires, d.bench.items.filter((i) => "table" in i.at), this.#overlay.wires, this.#overlay.selected, this.#jumper !== null]);
    if (key === this.#wireKey) return;
    this.#wireKey = key;
    const T = this.#T;
    for (const c of [...this.#wiresRoot.children]) {
      this.#wiresRoot.remove(c);
      c.traverse((o) => {
        const m = o as Three.Mesh;
        if (m.isMesh && m.geometry && !m.userData["shared"]) m.geometry.dispose();
      });
    }
    const lit = new Set(this.#overlay.wires);
    const tips: V3[] = [];
    const LIFT = 16; // where the cable leaves the pin's housing
    for (const w of d.bench.wires) {
      const a = this.endAt(w.a);
      const b = this.endAt(w.b);
      if (!a || !b) continue;
      const curve = this.#curve(a, b, LIFT);
      const glow = lit.has(w.id) || this.#overlay.selected === w.id;
      const mesh = new T.Mesh(new T.TubeGeometry(curve, 28, 0.75, 6, false), new T.MeshLambertMaterial({ color: WIRE_HEX[w.color], emissive: glow ? 0x3a6dff : 0x000000, emissiveIntensity: glow ? 0.6 : 0 }));
      mesh.userData["pick"] = "wire";
      mesh.userData["wire"] = w.id;
      this.#wiresRoot.add(mesh);
      tips.push(a, b);
    }
    this.#tips(tips);
    this.invalidate();
  }

  /** The pins at the wires' ends: one instanced mesh per part of the 28A pin model. */
  #tips(tips: readonly V3[]): void {
    const T = this.#T;
    if (!tips.length) return;
    const m = new T.Matrix4();
    const meshes: Three.Mesh[] = [];
    if (this.#jumper) this.#jumper.traverse((o) => (o as Three.Mesh).isMesh && meshes.push(o as Three.Mesh));
    if (!meshes.length) {
      const g = new T.BoxGeometry(2.54, 14, 2.54);
      g.translate(0, 7 + 1, 0);
      meshes.push(new T.Mesh(g, new T.MeshLambertMaterial({ color: 0x202020 })));
    }
    for (const src of meshes) {
      src.updateWorldMatrix(true, false);
      const inst = new T.InstancedMesh(src.geometry, src.material, tips.length);
      inst.userData["shared"] = true;
      const local = this.#jumper ? new T.Matrix4().makeScale(1000, 1000, 1000).multiply(src.matrixWorld) : new T.Matrix4();
      // The pin's tip (6 mm under its origin) goes 5 mm into the hole or header.
      tips.forEach((p, i) => inst.setMatrixAt(i, m.makeTranslation(p[0], p[1] + (this.#jumper ? 1 : -1), p[2]).multiply(local)));
      inst.instanceMatrix.needsUpdate = true;
      this.#wiresRoot.add(inst);
    }
  }

  #buildGhost(): void {
    const d = this.#data;
    const ghost = this.#overlay.ghost;
    const key = JSON.stringify(ghost);
    if (key === this.#ghostKey || !d) return;
    this.#ghostKey = key;
    const T = this.#T;
    this.#ghostRoot.clear();
    if (!ghost) return this.invalidate();
    const mat = new T.MeshBasicMaterial({ color: 0x2f80ed, transparent: true, opacity: 0.5, depthWrite: false });
    for (const item of ghost.items) {
      const fp = d.ctx.footprint(item);
      if (!fp) continue;
      const g = this.#ghostOf(item, fp, d, mat);
      this.#ghostRoot.add(g);
      // an arrow over it, pointing down
      const { origin } = itemOrigin(item, fp, d.ctx.grid);
      const arrow = new T.Mesh(new T.ConeGeometry(3, 8, 12), new T.MeshBasicMaterial({ color: 0x2f80ed }));
      arrow.rotation.x = Math.PI;
      arrow.position.set(origin[0], origin[1] + fp.size[1] + 14, origin[2]);
      this.#ghostRoot.add(arrow);
    }
    const ends = (e: BenchEnd): V3 | null => {
      if ("item" in e && ghost.items.some((i) => i.id === e.item)) {
        const item = ghost.items.find((i) => i.id === e.item)!;
        const fp = d.ctx.footprint(item);
        return fp ? (legSpots(item, fp, d.ctx.grid).find((s) => s.name === e.pin)?.at ?? null) : null;
      }
      return this.endAt(e);
    };
    for (const w of ghost.wires) {
      const a = ends(w.a);
      const b = ends(w.b);
      if (!a || !b) continue;
      const tube = new T.Mesh(new T.TubeGeometry(this.#curve(a, b, 16), 24, 0.9, 6, false), new T.MeshBasicMaterial({ color: WIRE_HEX[w.color], transparent: true, opacity: 0.6, depthWrite: false }));
      this.#ghostRoot.add(tube);
      for (const p of [a, b]) {
        const ring = new T.Mesh(new T.RingGeometry(1.2, 2, 16), new T.MeshBasicMaterial({ color: 0x2f80ed, side: T.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(p[0], p[1] + 0.1, p[2]);
        this.#ghostRoot.add(ring);
      }
    }
    this.invalidate();
  }

  #ghostOf(item: BenchItem, fp: Footprint, d: SceneData, mat: Three.Material): Three.Group {
    const T = this.#T;
    const g = new T.Group();
    const { origin } = itemOrigin(item, fp, d.ctx.grid);
    g.position.set(origin[0], origin[1], origin[2]);
    g.rotation.y = (item.rot * Math.PI) / 2;
    const url = d.modelUrl(item);
    const box = () => {
      const legY = Math.min(...fp.pins.map((p) => p.at[1]), 0);
      const b = new T.Mesh(new T.BoxGeometry(fp.size[0], fp.size[1] + legY, fp.size[2]), mat);
      b.position.y = (fp.size[1] + legY) / 2;
      g.add(b);
    };
    if (!url) box();
    else
      loadOnce(url)
        .then((src) => {
          const c = src.clone(true);
          c.scale.setScalar(1000);
          c.traverse((o) => {
            const m = o as Three.Mesh;
            if (m.isMesh) m.material = mat;
          });
          g.add(c);
          this.invalidate();
        })
        .catch(box);
    return g;
  }

  // ---- what the simulation does -----------------------------------------------------------------

  setLive(live: SceneLive): void {
    this.#live = live;
    this.#applyLive();
    this.invalidate();
  }

  #setAnim(b: Built, name: string, value: number): void {
    const a = b.anim.get(name);
    if (!a) return;
    const v = Math.max(a.min, Math.min(a.max, value));
    if (a.unit === "m") {
      const base = a.base as Three.Vector3;
      a.node.position.copy(base);
      a.node.position[a.axis] += v;
    } else {
      const base = a.base as Three.Euler;
      a.node.rotation.copy(base);
      a.node.rotation[a.axis] += (v * Math.PI) / 180;
    }
  }

  /**
   * A shaft at its angle. From a quarter turn per frame on, the mark no longer says which way it
   * goes: a blurred disc stands in, with the speed and its sense written over it. With reduced
   * motion, always so.
   */
  #turn(b: Built, shaft: NonNullable<Built["shaft"]>, live: ShaftLive | undefined): void {
    const a = b.anim.get("shaft")!;
    const angle = live?.angleRad ?? shaft.angle;
    const rpm = Math.round(live?.rpm ?? 0);
    const fast = Math.abs(angle - shaft.angle) > Math.PI / 2;
    shaft.angle = angle;
    a.node.rotation.copy(a.base as Three.Euler);
    // CW seen from the tip of the shaft: against the axis' own sense.
    if (!this.#reduce) a.node.rotation[a.axis] -= angle % (2 * Math.PI);
    shaft.blur.visible = rpm !== 0 && (fast || this.#reduce);
    shaft.tag.visible = rpm !== 0;
    const text = `${rpm > 0 ? "↻" : "↺"} ${Math.abs(rpm)} rpm`;
    if (rpm !== 0 && shaft.tag.userData["text"] !== text) this.#setText(shaft.tag, text);
  }

  #applyLive(): void {
    const live = this.#live;
    const T = this.#T;
    for (const [id, b] of this.#items) {
      const led = live.leds.get(id);
      const strip = live.strips.get(id);
      if (strip) {
        for (const [name, mats] of b.emitBy) {
          const c = strip[Number(name)];
          const peak = c ? Math.max(c.r, c.g, c.b) : 0;
          for (const m of mats) {
            if (c && peak) m.emissive = new T.Color(c.r / peak, c.g / peak, c.b / peak);
            // Its white body would wash a dim colour out: lit, it goes dark behind it.
            m.userData["body"] ??= m.color.getHex();
            m.color.setHex(peak ? 0x181818 : (m.userData["body"] as number));
            // A strip is often dimmed by its program: a low level still shows.
            m.emissiveIntensity = peak ? 0.5 + (peak / 255) * 1.9 : 0;
          }
        }
      } else if (b.emitBy.size > 1 || live.marks.has(id)) {
        // T2b.8: lights that are not one colour: a stepper's driver shows each coil
        const on = live.marks.get(id);
        for (const [name, mats] of b.emitBy) for (const m of mats) m.emissiveIntensity = (on?.[name] ?? 0) * 2.4;
      } else if (b.emit.length) {
        const level = led?.level ?? 0;
        for (const m of b.emit) {
          if (!this.#ledMat.has(m.uuid)) this.#ledMat.set(m.uuid, m);
          const base = m.userData["color"] as string | undefined;
          m.emissive = new T.Color(led?.color ?? base ?? m.color.getHex());
          m.emissiveIntensity = level * 2.4;
        }
        if (b.halo) {
          b.halo.visible = level > 0.02;
          (b.halo.material as Three.SpriteMaterial).opacity = Math.min(1, level * 0.9);
          (b.halo.material as Three.SpriteMaterial).color = new T.Color(led?.color ?? "#ff3030");
        }
      }
      if (b.horn) {
        const angle = live.servos.get(id);
        if (angle !== undefined) b.horn.target = Math.max(0, Math.min(180, angle));
        if (Math.abs(b.horn.target - b.horn.now) > 0.05) this.invalidate();
        else this.#setAnim(b, "horn", b.horn.now);
      }
      if (b.shaft) this.#turn(b, b.shaft, live.motors.get(id));
      const lever = b.anim.get("lever");
      if (lever) this.#setAnim(b, "lever", live.relays.get(id) ? lever.min : lever.max);
      if (b.anim.has("cap")) {
        const a = b.anim.get("cap")!;
        this.#setAnim(b, "cap", live.pressed.has(id) ? a.min : a.max);
      }
      if (b.anim.has("switch")) {
        const a = b.anim.get("switch")!;
        this.#setAnim(b, "switch", live.off.has(id) ? a.min : a.max);
      }
      if (b.anim.has("knob")) {
        const a = b.anim.get("knob")!;
        this.#setAnim(b, "knob", a.min + (live.knobs.get(id) ?? 0.5) * (a.max - a.min));
      }
      if (!live.buzzing.has(id)) b.group.position.x = b.group.userData["x"] as number;
      const note = b.group.getObjectByName("note") as Three.Sprite | undefined;
      if (live.buzzing.has(id) && !note) {
        const s = new T.Sprite(new T.SpriteMaterial({ map: this.#note, transparent: true, depthWrite: false }));
        s.name = "note";
        s.scale.set(10, 10, 1);
        s.position.set(6, 24, 0);
        b.group.add(s);
        this.invalidate();
      } else if (!live.buzzing.has(id) && note) b.group.remove(note);
      if (b.screen) {
        const lines = live.lcd.get(id) ?? [];
        const px = live.oled.get(id) ?? "";
        const text = b.screen.oled ? px : lines.join("\n");
        if (text !== b.screen.text) {
          b.screen.text = text;
          if (b.screen.oled) drawOled(b.screen.ctx, px);
          else drawLcd(b.screen.ctx, lines);
          b.screen.tex.needsUpdate = true;
        }
      }
      if (b.object) {
        const cm = live.cm.get(id) ?? 100;
        const front = b.object.userData["front"] as number;
        const dir = new T.Vector3(0, 0, 1).applyAxisAngle(new T.Vector3(0, 1, 0), b.group.rotation.y);
        b.object.position.copy(b.group.position).addScaledVector(dir, front + Math.min(400, cm) * OBJECT_MM_PER_CM);
        b.object.position.y = 0;
        b.object.rotation.y = b.group.rotation.y;
        b.object.userData["dir"] = dir;
        const text = `${Math.round(cm)} cm`;
        const label = b.object.userData["label"] as Three.Sprite | undefined;
        if (label && label.userData["text"] !== text) this.#setText(label, text);
      }
      if (b.lamp) {
        const lux = live.lux.get(id) ?? 300;
        const k = Math.min(1, lux / 1000);
        const bulb = b.lamp.userData["bulb"] as Three.Mesh<Three.BufferGeometry, Three.MeshStandardMaterial>;
        bulb.material.emissiveIntensity = 0.1 + k * 2;
        (b.lamp.userData["halo"] as Three.Sprite).material.opacity = k;
      }
    }
  }

  /** A flat label that faces the camera: white text on a dark rounded box. */
  #textSprite(text: string): Three.Sprite {
    const T = this.#T;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 96;
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.scale.set(36, 13.5, 1);
    sprite.renderOrder = 10;
    sprite.raycast = () => {};
    this.#setText(sprite, text);
    return sprite;
  }
  #setText(sprite: Three.Sprite, text: string): void {
    const tex = sprite.material.map as Three.CanvasTexture;
    const canvas = tex.image as HTMLCanvasElement;
    const c = canvas.getContext("2d");
    if (!c) return;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = "rgba(15, 23, 42, 0.85)";
    c.beginPath();
    c.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 22);
    c.fill();
    c.fillStyle = "#ffffff";
    c.font = "bold 54px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
    tex.needsUpdate = true;
    sprite.userData["text"] = text;
  }
  /** A ruler on the table in front of the sensor, marked in the centimetres it measures. */
  #ruler(): Three.Mesh {
    const T = this.#T;
    const len = RULER_CM * OBJECT_MM_PER_CM;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 1024;
    const c = canvas.getContext("2d");
    if (c) {
      c.fillStyle = "#f8e7a8";
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.strokeStyle = "#3b2f12";
      c.fillStyle = "#3b2f12";
      c.font = "bold 30px system-ui, sans-serif";
      c.textAlign = "left";
      c.textBaseline = "middle";
      for (let cm = 0; cm <= RULER_CM; cm += 10) {
        const y = (cm / RULER_CM) * (canvas.height - 24) + 12;
        const major = cm % 50 === 0;
        c.lineWidth = major ? 4 : 2;
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(major ? 46 : 26, y);
        c.stroke();
        if (major && cm > 0) c.fillText(`${cm}`, 52, y);
      }
    }
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    const mesh = new T.Mesh(new T.PlaneGeometry(14, len), new T.MeshBasicMaterial({ map: tex }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.raycast = () => {};
    return mesh;
  }
  /** The distance (cm) an HC-SR04 would measure with its object at a point of the table. */
  distanceFor(item: string, at: V3): number | null {
    const b = this.#items.get(item);
    if (!b?.object) return null;
    const dir = b.object.userData["dir"] as Three.Vector3 | undefined;
    if (!dir) return null;
    const front = b.object.userData["front"] as number;
    const rel = new this.#T.Vector3(at[0], 0, at[2]).sub(new this.#T.Vector3(b.group.position.x, 0, b.group.position.z));
    const along = rel.dot(dir) - front;
    return Math.max(2, Math.min(400, Math.round(along / OBJECT_MM_PER_CM)));
  }

  // ---- hover, selection, the dragged part --------------------------------------------------------

  setOverlay(o: Overlay): void {
    const before = this.#overlay;
    this.#overlay = o;
    if (before.wires !== o.wires || before.selected !== o.selected) this.#buildWires();
    if (before.ghost !== o.ghost) this.#buildGhost();
    this.#drawOverlay();
  }

  #drawOverlay(): void {
    const T = this.#T;
    const d = this.#data;
    this.#overlayRoot.clear();
    if (!d) return;
    const o = this.#overlay;
    const lit = new Set([...o.items, ...(o.selected ? [o.selected] : [])]);
    for (const [id, b] of this.#items) {
      const on = lit.has(id);
      if (on === Boolean(b.group.userData["lit"])) continue;
      b.group.userData["lit"] = on;
    }
    // the holes of the hovered row (or rail), as small green squares
    if (o.holes.length) {
      const inst = new T.InstancedMesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.75, depthWrite: false }), o.holes.length);
      const m = new T.Matrix4();
      const r = new T.Matrix4().makeRotationX(-Math.PI / 2);
      o.holes.forEach((h, i) => {
        const p = d.ctx.grid.holes.get(h);
        if (p) inst.setMatrixAt(i, m.makeTranslation(p[0], d.ctx.grid.top + 0.08, p[1]).multiply(r));
      });
      this.#overlayRoot.add(inst);
    }
    // a box around the selected or hovered parts
    for (const id of lit) {
      const b = this.#items.get(id);
      if (!b) continue;
      const helper = new T.BoxHelper(b.group, 0x2f80ed);
      this.#overlayRoot.add(helper);
    }
    if (o.preview) {
      const fp = d.ctx.footprint(o.preview.item);
      if (fp) {
        const mat = new T.MeshBasicMaterial({ color: o.preview.ok ? 0x22c55e : 0xef4444, transparent: true, opacity: 0.45, depthWrite: false });
        this.#overlayRoot.add(this.#ghostOf(o.preview.item, fp, d, mat));
        for (const leg of o.preview.legs) {
          const ring = new T.Mesh(new T.RingGeometry(0.9, 1.7, 16), new T.MeshBasicMaterial({ color: leg.hole && o.preview.ok ? 0x22c55e : 0xef4444, side: T.DoubleSide, depthTest: false }));
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(leg.at[0], d.ctx.grid.top + 0.15, leg.at[2]);
          ring.renderOrder = 3;
          this.#overlayRoot.add(ring);
        }
      }
    }
    if (o.pending) {
      const dot = new T.Mesh(new T.SphereGeometry(1.6, 12, 8), new T.MeshBasicMaterial({ color: 0x2f80ed, depthTest: false }));
      dot.position.set(o.pending[0], o.pending[1] + 1, o.pending[2]);
      dot.renderOrder = 3;
      this.#overlayRoot.add(dot);
    }
    this.invalidate();
  }

  /** The point (in CSS pixels of the canvas) a bench point is drawn at, for balloons over the parts. */
  screenOf(at: V3): { x: number; y: number; visible: boolean } {
    const v = new this.#T.Vector3(at[0], at[1], at[2]).project(this.camera);
    const r = this.#canvas.getBoundingClientRect();
    return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height, visible: v.z < 1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05 };
  }

  itemTop(id: string): V3 | null {
    const b = this.#items.get(id);
    if (!b) return null;
    const box = new this.#T.Box3().setFromObject(b.group);
    if (box.isEmpty()) return [b.group.position.x, b.group.position.y + 12, b.group.position.z];
    return [(box.min.x + box.max.x) / 2, box.max.y + 2, (box.min.z + box.max.z) / 2];
  }

  // ---- textures ---------------------------------------------------------------------------------

  #shadowTexture(): Three.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(128, 32, 4, 128, 32, 128);
      g.addColorStop(0, "rgba(40,30,20,0.32)");
      g.addColorStop(1, "rgba(40,30,20,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 64);
    }
    return new this.#T.CanvasTexture(c);
  }

  #glowTexture(): Three.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.35, "rgba(255,255,255,0.45)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }
    return new this.#T.CanvasTexture(c);
  }

  #noteTexture(): Three.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#1e3a8a";
      ctx.beginPath();
      ctx.ellipse(22, 46, 10, 7, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(29, 10, 4, 36);
      ctx.fillRect(29, 10, 18, 5);
    }
    return new this.#T.CanvasTexture(c);
  }

  dispose(): void {
    this.#disposed = true;
    cancelAnimationFrame(this.#raf);
    this.#ro.disconnect();
    this.scene.environment?.dispose();
    disposeStage(this.renderer, this.scene);
  }
}

/**
 * The LCD's 16×2 characters, drawn as 5×8 dots like the real display: a dot pattern per character
 * from a small canvas font, sampled once and cached.
 */
const glyphs = new Map<string, boolean[]>();
function glyphOf(ch: string): boolean[] {
  let g = glyphs.get(ch);
  if (g) return g;
  const c = document.createElement("canvas");
  c.width = 5;
  c.height = 8;
  const ctx = c.getContext("2d");
  g = new Array<boolean>(40).fill(false);
  if (ctx) {
    ctx.fillStyle = "#000";
    ctx.font = "8px monospace";
    ctx.textBaseline = "top";
    ctx.fillText(ch, 0, 0);
    const data = ctx.getImageData(0, 0, 5, 8).data;
    for (let i = 0; i < 40; i++) g[i] = (data[i * 4 + 3] ?? 0) > 90;
  }
  glyphs.set(ch, g);
  return g;
}

/** Línea P, P2: a 128×64 OLED: its lit dots over black (`px`: one bit a dot, hex, row by row). */
export function drawOled(ctx: CanvasRenderingContext2D, px: string): void {
  ctx.fillStyle = "#05070a";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const dot = ctx.canvas.width / 128;
  ctx.fillStyle = "#cdefff";
  for (let i = 0; i < px.length; i++) {
    const bits = Number.parseInt(px.charAt(i), 16);
    for (let k = 0; k < 4; k++) if ((bits >> (3 - k)) & 1) ctx.fillRect((((i * 4) % 128) + k) * dot, Math.floor(i / 32) * dot, dot, dot);
  }
}

export function drawLcd(ctx: CanvasRenderingContext2D, lines: readonly string[]): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = "#9bc23a";
  ctx.fillRect(0, 0, W, H);
  const cw = W / 16;
  const ch = H / 2;
  const dot = Math.min(cw / 6.2, ch / 9.4);
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 16; col++) {
      const chr = lines[row]?.[col] ?? " ";
      const g = glyphOf(chr);
      const x0 = col * cw + (cw - dot * 5.6) / 2;
      const y0 = row * ch + (ch - dot * 8.6) / 2;
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = g[i] ? "#16260a" : "rgba(30,60,10,0.12)";
        ctx.fillRect(x0 + (i % 5) * dot * 1.12, y0 + Math.floor(i / 5) * dot * 1.08, dot, dot);
      }
    }
}
