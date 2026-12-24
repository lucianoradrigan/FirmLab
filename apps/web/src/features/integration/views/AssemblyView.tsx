import type { Playback } from "@firmlab/sim-core";
import type * as Three from "three";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Assembly, type AssemblyLive, assemblyLive, type BoardFacts, layoutAssembly, MODULE } from "@/domain/assembly/assembly";
import type { Board } from "@/domain/board";
import type { ProjectState } from "@/domain/integration";
import { partsLive } from "@/domain/parts/live";
import { type PartsScene, sceneFrom, type ScenePart, sceneParts } from "@/domain/parts/scene-live";
import { DEFAULT_LEDS } from "@/domain/project-wiring";
import { BUS_COLOR } from "@/domain/schematic/colors";
import { liveNets } from "@/domain/schematic/live";
import { buildNetlist } from "@/domain/schematic/netlist";
import { chooseLight, isLowEnd, sessionLight, useQualityChoice } from "@/lib/quality3d";
import { loadGlb, UNITS_PER_MM } from "@/features/home/board3d/glb-scene";
import { modelFile } from "@/features/home/board3d/model-light";
import { kitOf } from "@/platform/board-registry";
import { PI_HEADERS } from "@/platform/board-mechanics";
import { catalog } from "@/platform/module-registry";
import type { Stage3d, ThreeModule } from "@/ui/stage3d/stage3d";
import { StageBox } from "@/ui/stage3d/StageBox";
import { useStage3d } from "@/ui/stage3d/use-stage";
import { webglAvailable, webglRenderer } from "@/ui/stage3d/webgl";
import { ProjectDiagram } from "../ProjectDiagram";
import { useModuleText } from "../module-text";
import { projectLive, useProjectLive, useProjectLoads, useProjectOff, useProjectViews } from "./project-live";
import styles from "./Views.module.css";

// Etapa 20.6: the project assembled in 3D. The boards with their models (the light version in
// basic quality, Etapa 20.7), each part as a generic breakout module made here, and a curved wire
// in its bus's colour from the board's pin to the module's. Joined to the simulation: an LED at 1
// lights, a relay switches, a pulse runs along a wire while its bus is busy (not with reduced
// motion), and the same states are listed in text under the view. Without WebGL, or in basic
// quality on a machine that draws in software, the 2D diagram stands in (and 3D is one click away).

const MM = UNITS_PER_MM;
const v3 = (T: ThreeModule, p: readonly [number, number, number]) => new T.Vector3(p[0] * MM, p[1] * MM, p[2] * MM);

/** Etapa 23.4: boxes and cylinders (radius, height) for the parts of Etapa 23, in scene units. */
interface Shape {
  readonly kind: "box" | "cyl";
  readonly size: readonly number[];
  readonly at: readonly [number, number, number];
  readonly color: number;
  /** A cylinder on its side (a wheel). */
  readonly turn?: boolean;
  /** T2.5: it moves with the part's axle, which stands here; `at` is then from it. */
  readonly on?: readonly [number, number, number];
}
const PART_SHAPES: Readonly<Record<string, readonly Shape[]>> = {
  servo: [
    { kind: "box", size: [1.6, 1.0, 0.8], at: [0, 0.66, 0.2], color: 0x1e3a8a },
    { kind: "cyl", size: [0.16, 0.2], at: [-0.4, 1.26, 0.2], color: 0xf5f5f5 },
    { kind: "box", size: [0.2, 0.06, 1.0], at: [0, 0.12, 0.4], color: 0xf5f5f5, on: [-0.4, 1.26, 0.2] },
  ],
  "dc-motor": [
    { kind: "box", size: [1.2, 0.7, 0.7], at: [-0.2, 0.51, 0.2], color: 0xf2c94c },
    { kind: "cyl", size: [0.55, 0.25], at: [0, 0, 0], color: 0x222222, turn: true, on: [0.6, 0.6, 0.2] },
    { kind: "cyl", size: [0.38, 0.04], at: [0.14, 0, 0], color: 0xf5f5f5, turn: true, on: [0.6, 0.6, 0.2] },
    { kind: "box", size: [0.04, 0.42, 0.14], at: [0.17, 0.21, 0], color: 0xd22a20, on: [0.6, 0.6, 0.2] },
  ],
  // Línea T, T2b.8
  "stepper-28byj48": [
    { kind: "box", size: [1.0, 0.16, 1.0], at: [-0.75, 0.24, 0.2], color: 0x1f7a4a },
    { kind: "cyl", size: [0.6, 0.6], at: [0.5, 0.46, 0.2], color: 0xb8bcc2 },
    { kind: "box", size: [0.08, 0.5, 0.12], at: [0, 0, 0], color: 0xc9a227, on: [0.5, 0.95, 0.2] },
    { kind: "box", size: [0.5, 0.06, 0.14], at: [0, 0.22, 0.2], color: 0xd22a20, on: [0.5, 0.95, 0.2] },
  ],
  "servo-continuous": [
    { kind: "box", size: [1.6, 1.0, 0.8], at: [0, 0.66, 0.2], color: 0x263238 },
    { kind: "cyl", size: [0.45, 0.1], at: [0, 0, 0], color: 0xf5f5f5, on: [-0.3, 1.25, 0.2] },
    { kind: "box", size: [0.12, 0.05, 0.42], at: [0, 0.07, 0.2], color: 0xd22a20, on: [-0.3, 1.25, 0.2] },
  ],
  "lipo-1s": [
    { kind: "box", size: [2.2, 0.5, 1.1], at: [0, 0.42, 0.1], color: 0x1f5fbf },
    { kind: "box", size: [0.3, 0.52, 1.12], at: [0.8, 0.42, 0.1], color: 0xf2bc2e },
  ],
  "lipo-2s": [
    { kind: "box", size: [2.2, 0.7, 1.1], at: [0, 0.52, 0.1], color: 0x1f5fbf },
    { kind: "box", size: [0.3, 0.72, 1.12], at: [0.8, 0.52, 0.1], color: 0xf2bc2e },
  ],
  "lipo-3s": [
    { kind: "box", size: [2.2, 0.9, 1.1], at: [0, 0.62, 0.1], color: 0x1f5fbf },
    { kind: "box", size: [0.3, 0.92, 1.12], at: [0.8, 0.62, 0.1], color: 0xf2bc2e },
  ],
  "buck-5v": [
    { kind: "box", size: [1.7, 0.08, 0.9], at: [0, 0.2, 0.1], color: 0x1f5fbf },
    { kind: "box", size: [0.5, 0.3, 0.5], at: [0.3, 0.39, 0.1], color: 0x2b2b2e },
    { kind: "box", size: [0.4, 0.2, 0.4], at: [-0.4, 0.34, 0.1], color: 0x111111 },
  ],
  "battery-3aa": [
    { kind: "box", size: [2.2, 0.5, 1.4], at: [0, 0.41, 0.1], color: 0x2b2b2e },
    { kind: "cyl", size: [0.2, 1.9], at: [0, 0.62, -0.3], color: 0xb87322, turn: true },
    { kind: "cyl", size: [0.2, 1.9], at: [0, 0.62, 0.1], color: 0xb87322, turn: true },
    { kind: "cyl", size: [0.2, 1.9], at: [0, 0.62, 0.5], color: 0xb87322, turn: true },
  ],
  "buzzer-active": [{ kind: "cyl", size: [0.45, 0.5], at: [0, 0.41, 0.2], color: 0x111111 }],
  "buzzer-passive": [{ kind: "cyl", size: [0.45, 0.45], at: [0, 0.39, 0.2], color: 0x2e7d32 }],
  "ws2812b-strip": [{ kind: "box", size: [2.2, 0.06, 0.5], at: [0, 0.2, 0.2], color: 0xeeeeee }],
  "hc-sr04": [
    { kind: "cyl", size: [0.4, 0.5], at: [-0.5, 0.41, 0.2], color: 0xc0c0c0 },
    { kind: "cyl", size: [0.4, 0.5], at: [0.5, 0.41, 0.2], color: 0xc0c0c0 },
  ],
  ldr: [{ kind: "cyl", size: [0.22, 0.12], at: [0, 0.22, 0.2], color: 0xd84315 }],
  "keypad-4x4": [
    { kind: "box", size: [1.6, 0.05, 1.4], at: [0, 0.19, 0.1], color: 0x111111 },
    { kind: "box", size: [1.3, 0.08, 1.1], at: [0, 0.24, 0.1], color: 0xe0e0e0 },
  ],
};

const MODULE_COLOR: Readonly<Record<string, number>> = { sensor: 0x6a1b9a, actuator: 0x0d47a1, input: 0x1b5e20, display: 0x263238, peripheral: 0x37474f, power: 0x2b2b2e };

interface Built {
  leds: Map<string, Three.MeshStandardMaterial>;
  glows: Map<string, Three.Mesh<Three.SphereGeometry, Three.MeshBasicMaterial>>;
  relays: Map<string, Three.Object3D>;
  /** T2.5: what turns (a servo's arm, a motor's wheel) and a strip's LEDs. */
  axles: Map<string, Three.Group>;
  strips: Map<string, Three.MeshStandardMaterial[]>;
  pulses: Map<string, { curve: Three.CatmullRomCurve3; dot: Three.Mesh }>;
  pcbs: Map<string, Three.MeshStandardMaterial>;
}

function buildAssembly(T: ThreeModule, S: Stage3d, a: Assembly, boards: ReadonlyMap<string, Board>, lite: boolean, partName: (id: string) => string, ledsOf: (id: string) => number): Built {
  const root = new T.Group();
  S.scene.add(root);
  const built: Built = { leds: new Map(), glows: new Map(), relays: new Map(), axles: new Map(), strips: new Map(), pulses: new Map(), pcbs: new Map() };
  for (const b of a.boards) {
    const board = boards.get(b.id);
    const holder = new T.Group();
    holder.position.copy(v3(T, b.at));
    root.add(holder);
    const model = board?.model3d;
    const src = model && "src" in model ? modelFile(model, lite ? "basic" : "high") : null;
    const slab = () => {
      // A drawn board (or a model that does not load): its PCB and its two pin headers.
      const pcb = new T.Mesh(new T.BoxGeometry(b.w * MM, 0.16, b.h * MM), new T.MeshStandardMaterial({ color: 0x1d5f3a, roughness: 0.8 }));
      pcb.position.y = -0.08;
      holder.add(pcb);
      for (const side of [-1, 1]) {
        const strip = new T.Mesh(new T.BoxGeometry((b.w - 8) * MM, 0.85, 0.25), new T.MeshStandardMaterial({ color: 0x111111 }));
        strip.position.set(0, 0.42, side * (b.h / 2 - 2.54) * MM);
        holder.add(strip);
      }
    };
    if (src && model && "frame" in model && model.frame === "board") {
      loadGlb(src)
        .then((scene) => {
          if (S.disposed) return;
          const inner = new T.Group();
          inner.scale.setScalar(MM);
          inner.add(scene);
          holder.add(inner);
          S.outline();
        })
        .catch(() => {
          if (!S.disposed) slab();
        });
    } else slab();
    S.label(board?.display.short ?? b.id, v3(T, [b.at[0], 14, b.at[2] - b.h / 2 - 4]), () => true, styles.stageLabel);
  }
  for (const p of a.parts) {
    const mod = catalog.module(p.module);
    const g = new T.Group();
    g.position.copy(v3(T, p.at));
    g.userData["part"] = p.id;
    root.add(g);
    const pcbMat = new T.MeshStandardMaterial({ color: MODULE_COLOR[mod?.kind ?? ""] ?? 0x37474f, roughness: 0.7 });
    built.pcbs.set(p.id, pcbMat);
    const pcb = new T.Mesh(new T.BoxGeometry(MODULE.w * MM, 0.16, MODULE.d * MM), pcbMat);
    pcb.position.y = 0.08;
    pcb.userData["part"] = p.id;
    g.add(pcb);
    const gold = new T.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8, roughness: 0.3 });
    for (const pin of Object.values(p.pins)) {
      const post = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, MODULE.pinTop * MM, 6), gold);
      post.position.set((pin[0] - p.at[0]) * MM, (MODULE.pinTop / 2) * MM, (pin[2] - p.at[2]) * MM);
      g.add(post);
    }
    if (p.module === "led" || p.module === "led-rgb") {
      const mat = new T.MeshStandardMaterial({ color: 0x5c1814, emissive: 0x000000, transparent: true, opacity: 0.9 });
      const dome = new T.Mesh(new T.CylinderGeometry(0.25, 0.25, 0.5, 20), mat);
      dome.position.set(0, 0.42, 0.2);
      const cap = new T.Mesh(new T.SphereGeometry(0.25, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat);
      cap.position.set(0, 0.67, 0.2);
      // Off it is dark; its light grows with the duty, and so does the glow around it.
      const glow = new T.Mesh(new T.SphereGeometry(0.55, 20, 14), new T.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
      glow.position.set(0, 0.6, 0.2);
      built.glows.set(p.id, glow);
      g.add(dome, cap, glow);
      built.leds.set(p.id, mat);
    } else if (p.module === "relay") {
      const box = new T.Mesh(new T.BoxGeometry(1.5, 1.2, 1.0), new T.MeshStandardMaterial({ color: 0x1565c0 }));
      box.position.set(0, 0.76, 0.2);
      const lever = new T.Mesh(new T.BoxGeometry(0.08, 0.5, 0.08), new T.MeshStandardMaterial({ color: 0xeeeeee }));
      lever.position.set(0.55, 1.5, 0.2);
      g.add(box, lever);
      built.relays.set(p.id, lever);
      const mat = new T.MeshStandardMaterial({ color: 0xff3b30, emissive: 0x000000 });
      const led = new T.Mesh(new T.BoxGeometry(0.12, 0.08, 0.12), mat);
      led.position.set(-0.7, 0.2, 0.6);
      g.add(led);
      built.leds.set(p.id, mat);
    } else if (p.module === "button") {
      const body = new T.Mesh(new T.BoxGeometry(0.6, 0.35, 0.6), new T.MeshStandardMaterial({ color: 0x222222 }));
      body.position.set(0, 0.33, 0.2);
      const cap = new T.Mesh(new T.CylinderGeometry(0.18, 0.18, 0.15, 16), new T.MeshStandardMaterial({ color: 0xd32f2f }));
      cap.position.set(0, 0.58, 0.2);
      g.add(body, cap);
    } else if (p.module === "potentiometer") {
      const knob = new T.Mesh(new T.CylinderGeometry(0.35, 0.35, 0.6, 24), new T.MeshStandardMaterial({ color: 0x455a64 }));
      knob.position.set(0, 0.46, 0.2);
      g.add(knob);
    } else if (PART_SHAPES[p.module]) {
      // Etapa 23.4: FirmLab's simple shapes of the parts of Etapa 23 (not a maker's model).
      for (const m of PART_SHAPES[p.module] ?? []) {
        const geo = m.kind === "box" ? new T.BoxGeometry(m.size[0], m.size[1], m.size[2]) : new T.CylinderGeometry(m.size[0], m.size[0], m.size[1], 24);
        const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color: m.color, roughness: 0.6 }));
        mesh.position.set(m.at[0], m.at[1], m.at[2]);
        if (m.turn) mesh.rotation.z = Math.PI / 2;
        if (!m.on) {
          g.add(mesh);
          continue;
        }
        let axle = built.axles.get(p.id);
        if (!axle) {
          axle = new T.Group();
          axle.position.set(...m.on);
          axle.userData["upright"] = p.module !== "dc-motor";
          g.add(axle);
          built.axles.set(p.id, axle);
        }
        axle.add(mesh);
      }
      if (p.module === "ws2812b-strip") {
        const n = Math.min(30, ledsOf(p.id));
        const w = 2.1 / n;
        built.strips.set(
          p.id,
          Array.from({ length: n }, (_, i) => {
            const mat = new T.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0x000000 });
            const led = new T.Mesh(new T.BoxGeometry(Math.min(0.22, w * 0.8), 0.08, 0.24), mat);
            led.position.set(-1.05 + (i + 0.5) * w, 0.27, 0.2);
            g.add(led);
            return mat;
          }),
        );
      }
    } else {
      const chip = new T.Mesh(new T.BoxGeometry(0.6, 0.12, 0.6), new T.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 }));
      chip.position.set(0, 0.22, 0.25);
      g.add(chip);
    }
    S.label(partName(p.id), v3(T, [p.at[0], 14, p.at[2] + MODULE.d / 2]), () => true, styles.stageLabel);
  }
  for (const w of a.wires) {
    const curve = new T.CatmullRomCurve3(w.points.map((pt) => v3(T, pt)));
    const tube = new T.Mesh(new T.TubeGeometry(curve, 48, 0.055, 6, false), new T.MeshStandardMaterial({ color: BUS_COLOR[w.bus], roughness: 0.5 }));
    tube.userData["part"] = w.part || undefined;
    root.add(tube);
    const dot = new T.Mesh(new T.SphereGeometry(0.13, 12, 8), new T.MeshBasicMaterial({ color: 0xffffff }));
    dot.visible = false;
    root.add(dot);
    built.pulses.set(w.key, { curve, dot });
  }
  S.occludeWith(root);
  return built;
}

function applyLive(T: ThreeModule, built: Built, live: AssemblyLive, selected: string | null, t: number, reduce: boolean, now: ReadonlyMap<string, PartsScene>) {
  const seen = <K extends "leds" | "servos" | "motors" | "relays" | "strips">(kind: K, part: string) => {
    for (const s of now.values()) {
      const v = (s[kind] as ReadonlyMap<string, unknown>).get(part);
      if (v !== undefined) return v as PartsScene[K] extends ReadonlyMap<string, infer V> ? V : never;
    }
    return undefined;
  };
  // Línea T, T1.5: an LED is as bright as the fraction of this frame it was on; a pulse shorter than
  // a frame shows in the frame it falls in.
  for (const [part, mat] of built.leds) {
    const led = seen("leds", part);
    if (led && led.level > 0) mat.emissive.set(led.color);
    else mat.emissive.setHex(0xff2a1a);
    const level = led?.level ?? (live.on.has(part) ? 1 : 0);
    mat.emissiveIntensity = level * 1.4;
    const glow = built.glows.get(part);
    if (glow) {
      glow.material.opacity = level * 0.55;
      glow.material.color.copy(mat.emissive);
      glow.scale.setScalar(0.6 + level * 0.6);
    }
  }
  for (const [part, lever] of built.relays) lever.rotation.z = (seen("relays", part) ?? live.on.has(part)) ? -0.5 : 0.3;
  // T2.5: the servo goes to its angle and the wheel turns, CW seen from its tip.
  for (const [part, axle] of built.axles) {
    const angle = seen("servos", part);
    if (angle !== undefined) axle.rotation.y = ((angle - 90) * Math.PI) / 180;
    const shaft = seen("motors", part);
    if (shaft && !reduce) {
      // a wheel on its side, or a shaft that points up (a stepper, a continuous servo)
      if (axle.userData["upright"]) axle.rotation.y = -(shaft.angleRad % (2 * Math.PI));
      else axle.rotation.x = -(shaft.angleRad % (2 * Math.PI));
    }
  }
  for (const [part, mats] of built.strips) {
    const colors = seen("strips", part) ?? [];
    mats.forEach((mat, i) => {
      const c = colors[i];
      const peak = c ? Math.max(c.r, c.g, c.b) : 0;
      if (c && peak) mat.emissive.setRGB(c.r / peak, c.g / peak, c.b / peak);
      mat.emissiveIntensity = peak ? 0.3 + (peak / 255) * 0.9 : 0;
    });
  }
  for (const [part, mat] of built.pcbs) mat.emissive = new T.Color(part === selected ? 0x1f6feb : 0x000000);
  for (const [key, { curve, dot }] of built.pulses) {
    const busy = live.busy.has(key) && !reduce;
    dot.visible = busy;
    if (busy) dot.position.copy(curve.getPointAt((t / 900) % 1));
  }
}

/** T2.3: each running board's parts, frame by frame, from the recording of its run. */
function boardScenes(partsOf: () => readonly { board: string; parts: readonly ScenePart[] }[]) {
  const cursors = new WeakMap<Playback, { next: ReturnType<Playback["frames"]>; angles: Map<string, number> }>();
  return (wall: number): Map<string, PartsScene> => {
    const out = new Map<string, PartsScene>();
    for (const { board, parts } of partsOf()) {
      const run = projectLive.allRuns().get(board);
      if (!run || !projectLive.allViews().has(board)) continue;
      let c = cursors.get(run.playback);
      if (!c) cursors.set(run.playback, (c = { next: run.playback.frames(), angles: new Map() }));
      out.set(board, sceneFrom(run.playback, run.shafts, parts, c.next(wall), c.angles));
    }
    return out;
  };
}

function Scene(props: { readonly a: Assembly; readonly parts: NonNullable<ProjectState["parts"]>; readonly boards: ReadonlyMap<string, Board>; readonly lite: boolean; readonly partName: (id: string) => string; readonly live: AssemblyLive; readonly selected: string | null; readonly onSelect: (part: string | null) => void }) {
  const { t } = useTranslation("integration");
  const { a } = props;
  const byBoard = useMemo(() => [...props.boards.keys()].map((board) => ({ board, parts: sceneParts(props.parts, board, catalog.module) })), [props.boards, props.parts]);
  const latest = useRef({ live: props.live, selected: props.selected, parts: byBoard });
  // The frame loop reads the newest state through a ref, written after each render.
  useEffect(() => {
    latest.current = { live: props.live, selected: props.selected, parts: byBoard };
  });
  const [fps, setFps] = useState<number | null>(null);
  const cx = ((a.extent.min[0] + a.extent.max[0]) / 2) * MM;
  const cz = ((a.extent.min[2] + a.extent.max[2]) / 2) * MM;
  const span = Math.max(a.extent.max[0] - a.extent.min[0], a.extent.max[2] - a.extent.min[2]) * MM;
  const stage = useStage3d(
    { target: { x: cx, y: 0.5, z: cz }, radius: span * 1.3 + 4, az: 0.35, el: 0.85, fov: 32, fitWidth: span * 1.7 + 4, zoom: [0.3, 2.2], dragOn: "canvas" },
    (T, S) => {
      const built = buildAssembly(T, S, a, props.boards, props.lite, props.partName, (id) => props.parts.find((p) => p.id === id)?.options?.leds ?? DEFAULT_LEDS);
      // FPS, counted by the stage's own frames: shown under the view and read by the checks.
      const scenesNow = boardScenes(() => latest.current.parts);
      let frames = 0;
      let since = performance.now();
      // The stage's frame hook gets seconds.
      S.onFrame((seconds) => {
        const now = seconds * 1000;
        applyLive(T, built, latest.current.live, latest.current.selected, now, S.reduce, scenesNow(performance.now()));
        frames++;
        if (now - since >= 1000) {
          setFps(Math.round((frames * 1000) / (now - since)));
          frames = 0;
          since = now;
        }
      });
    },
  );
  return (
    <div className={styles.assembly} data-fps={fps ?? undefined}>
      <StageBox
        {...stage}
        label={t("assembly.label", { parts: a.parts.length, wires: a.wires.length })}
        fallback={t("assembly.fallback")}
        onClick={(e) => {
          const hit = stage.stageRef.current?.pick(e.clientX, e.clientY);
          let o: Three.Object3D | null = hit?.object ?? null;
          while (o && o.userData["part"] === undefined) o = o.parent;
          props.onSelect((o?.userData["part"] as string | undefined) ?? null);
        }}
      />
      {fps !== null ? <p className={styles.muted}>{t("assembly.fps", { fps })}</p> : null}
    </div>
  );
}

export function AssemblyView(props: {
  readonly state: ProjectState;
  readonly boardOf: (id: string) => Board | undefined;
  readonly partLabel: (id: string) => string;
  readonly selected: string | null;
  readonly onSelect: (part: string | null) => void;
}) {
  const { t } = useTranslation("integration");
  const { t: tp } = useTranslation("parts");
  const moduleText = useModuleText();
  const choice = useQualityChoice();
  const { state, boardOf } = props;
  const [force, setForce] = useState(false);
  const netlist = useMemo(() => buildNetlist(state, catalog, { boardName: (id) => boardOf(id)?.display.short ?? id, partName: (m) => moduleText.name(m) }), [state, boardOf, moduleText]);
  const a = useMemo(() => {
    const facts = (id: string): BoardFacts | undefined => {
      const board = boardOf(id);
      if (!board) return undefined;
      const kit = kitOf(id);
      const pi = PI_HEADERS.get(id);
      return { board, ...(kit ? { kit } : {}), ...(pi ? { piHeader: pi } : {}) };
    };
    return layoutAssembly(
      state,
      facts,
      (b, pin) => {
        const net = netlist.pinNets.get(`${b}|${pin}`);
        const bus = netlist.nets.find((x) => x.name === net)?.bus;
        return net && bus ? { net, bus } : undefined;
      },
      (m) => catalog.module(m)?.signals.map((s) => s.name) ?? [],
    );
  }, [state, boardOf, netlist]);
  const boards = useMemo(() => new Map(state.boards.flatMap((id) => (boardOf(id) ? [[id, boardOf(id) as Board] as const] : []))), [state.boards, boardOf]);
  const input = useProjectLive();
  const views = useProjectViews();
  const loads = useProjectLoads();
  const off = useProjectOff();
  const live = assemblyLive(a, liveNets(netlist, input), partsLive(state.parts ?? [], catalog.module, input.pins, (b) => views.get(b), off));
  // The scene is built once: a change in the project builds it again.
  const sceneKey = JSON.stringify([a.boards, a.wires.map((w) => [w.key, w.bus, w.points])]);
  const light = chooseLight(choice, { renderer: webglRenderer(), cores: navigator.hardwareConcurrency }, sessionLight.downgraded());
  const lowEnd = isLowEnd({ renderer: null, cores: navigator.hardwareConcurrency });
  const show3d = webglAvailable() && (force || light === "high");
  const approx = a.approximate.map((k) => k.split("|")).map(([b = "", pin = "", src = ""]) => t(src === "nearest" ? "assembly.approx.nearest" : "assembly.approx.estimated", { board: boardOf(b)?.display.short ?? b, pin }));

  return (
    <div className={styles.view}>
      {show3d ? (
        <Scene key={sceneKey} a={a} parts={state.parts ?? []} boards={boards} lite={light === "basic" || lowEnd} partName={props.partLabel} live={live} selected={props.selected} onSelect={props.onSelect} />
      ) : (
        <>
          <p className={styles.muted}>{webglAvailable() ? t("assembly.basic") : t("assembly.noWebgl")}</p>
          {webglAvailable() ? (
            <p>
              <button type="button" className={styles.plain} onClick={() => setForce(true)}>
                {t("assembly.force")}
              </button>
            </p>
          ) : null}
          <ProjectDiagram bare state={state} boardOf={boardOf} partLabel={props.partLabel} selected={props.selected} />
        </>
      )}
      <ul className={styles.states} aria-label={t("assembly.states")} aria-live="polite">
        {live.lines.length === 0 ? <li className={styles.muted}>{t("assembly.noState")}</li> : null}
        {live.lines.map((l) => (
          <li key={l.part}>
            <strong>{props.partLabel(l.part)}</strong> {t(`assembly.state.${l.state}`, { detail: l.detail })}
            {l.amount ? ` · ${t(`assembly.amount.${l.amount.kind}`, { count: l.amount.value, value: l.amount.value })}` : null}
            {l.motor ? ` · ${tp(`sim.motor.${l.motor.mode}`, { rpm: Math.round(Math.abs(l.motor.rpm) * (1 - (loads.get(l.part) ?? 0))) })}` : null}
            {l.motor && l.motor.basis !== "table" ? ` · ${tp(`sim.motor.basis.${l.motor.basis}`)}` : null}
          </li>
        ))}
      </ul>
      {approx.length ? (
        <details>
          <summary>{t("assembly.approxTitle", { count: approx.length })}</summary>
          <ul className={styles.notes}>
            {approx.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
