import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { benchGraph, type BenchWarning, endNode, legKey } from "@/domain/bench/connect";
import { addWire, deleteItem, deleteWire, dropSpot, fitOf, moveItem, newItemId, placeItem } from "@/domain/bench/edit";
import { bandsOf } from "@/domain/bench/bands";
import { type Footprint, holeRowCol, legSpots, type V3 } from "@/domain/bench/geometry";
import type { Bench, BenchEnd, BenchItem, WireColor } from "@/domain/bench/model";
import { WIRE_COLORS } from "@/domain/bench/model";
import type { Part, ProjectState } from "@/domain/integration";
import { useModuleText } from "@/features/integration/module-text";
import { chooseLight, qualityChoice, sessionLight } from "@/lib/quality3d";
import { FRAME_WATCH_START, type FrameWatch, watchFrame } from "./frame-watch";
import { webglAvailable, webglRenderer } from "@/ui/stage3d/webgl";
import { Bench2d, type Surface } from "./Bench2d";
import { benchModel, drawerImage, firstFit, footprintFor, wireEnds } from "./bench-data";
import styles from "./Bench.module.css";
import { BenchScene, type CameraView, NO_LIVE, NO_OVERLAY, type Overlay, type Pick, type SceneLive } from "./scene";

// Etapa 28B.3–28B.7: the bench, where the student builds the circuit. The parts drawer on the left,
// the bench in the middle (3D, or 2D from above when there is no WebGL or it is too slow), the
// warnings and the chosen thing's properties on the right. Placing, wiring, moving, deleting and
// the parts the student touches (button, knob, keypad, the object in front of the ultrasonic
// sensor) all go through here; the page keeps the bench, its history and the simulation.

export interface DrawerEntry {
  readonly key: string;
  /** A project part not on the bench yet. */
  readonly part?: Part;
  /** A module of the kit (a new part when placed: «Create your own»). */
  readonly module?: string;
  /** A resistor of this value. */
  readonly ohms?: number;
}

export interface BenchLive {
  readonly scene: SceneLive;
  /**
   * Línea T, T1.5: the scene at the instant to draw, read from the run's recording once per frame,
   * without React. Null: the same as before.
   */
  readonly frame?: () => SceneLive | null;
  /** The simulation runs: a click on a button, knob or key works it (else it chooses the part). */
  readonly running: boolean;
  readonly onPress: (item: string, down: boolean) => void;
  readonly onKnob: (item: string, value: number) => void;
  readonly onCm: (item: string, cm: number) => void;
  readonly onKey: (item: string, key: number) => void;
  /** Línea T, T2b.3: a battery holder's switch. */
  readonly onSwitch: (item: string) => void;
}

export interface BenchEditorProps {
  readonly state: ProjectState;
  readonly bench: Bench;
  readonly onBench: (next: Bench) => void;
  readonly drawer?: readonly DrawerEntry[];
  /** A new part from the kit placed on the bench: the page adds it to the project with its item. */
  readonly onPlaceNew?: (module: string, item: Omit<BenchItem, "id" | "part">) => void;
  readonly onPartOption?: (part: string, options: Partial<NonNullable<Part["options"]>>) => void;
  readonly live?: BenchLive;
  readonly ghost?: Bench | null;
  /** The board pins a guided project uses (a warning when one is left free). */
  readonly expected?: readonly string[];
  readonly readOnly?: boolean;
  /** Small, as the University's «this is how it will look» (no drawer, no side panel). */
  readonly compact?: boolean;
  readonly history?: { readonly undo: () => void; readonly redo: () => void; readonly canUndo: boolean; readonly canRedo: boolean };
  readonly onTidy?: () => void;
  /** The part chosen (synced with the schematic and the parts list). */
  readonly selected?: string | null;
  /**
   * Etapa 28.1.1: while the student builds, only a short is shown. The other warnings appear when this
   * number changes (a guided step done), when the code runs, or after a quiet moment.
   */
  readonly reveal?: number;
  readonly onSelect?: (part: string | null) => void;
  readonly title: string;
  readonly children?: ReactNode;
}

type Drag =
  | { readonly kind: "new"; readonly entry: DrawerEntry; rot: number; at: string | null; pointer: number }
  | { readonly kind: "item"; readonly id: string; rot: number; at: string | null | { table: [number, number] }; moved: boolean; readonly x: number; readonly y: number; readonly pointer: number; readonly grab: V3 }
  | { readonly kind: "orbit"; x: number; y: number; moved: boolean; readonly pointer: number }
  | { readonly kind: "knob"; readonly item: string; readonly y: number; readonly start: number; readonly pointer: number }
  | { readonly kind: "object"; readonly item: string; readonly pointer: number }
  | { readonly kind: "press"; readonly item: string; readonly pointer: number };

/** How long a tip shown by a touch stays (ms). */
const TOUCH_TIP_MS = 2500;
/** Parts with polarity: which leg is + and which −. */
const POLAR: Readonly<Record<string, { readonly plus: string; readonly minus: string }>> = {
  led: { plus: "ANODE", minus: "K" },
  "buzzer-active": { plus: "IN", minus: "GND" },
};

/** A quiet moment after the last change: the warnings beyond a short appear. */
const QUIET_MS = 5000;

const pickEnd = (p: Pick): BenchEnd | null => (p.kind === "hole" ? { hole: p.hole } : p.kind === "board" ? { board: p.pin } : p.kind === "leg" ? { item: p.item, pin: p.pin } : null);

export function BenchEditor(props: BenchEditorProps) {
  const { t } = useTranslation("bench");
  const moduleText = useModuleText();
  const { state, bench, readOnly } = props;
  const parts = useMemo(() => new Map((state.parts ?? []).map((p) => [p.id, p])), [state.parts]);
  const itemLabel = useCallback(
    (item: BenchItem): string => {
      if (item.ohms !== undefined) return t("resistor", { value: ohmsText(item.ohms) });
      const part = item.part ? parts.get(item.part) : undefined;
      if (!part) return item.id;
      const name = moduleText.name(part.module);
      const color = part.module === "led" ? (part.options?.color ?? "red") : null;
      return color ? `${name} (${t(`color.${color}`)})` : name;
    },
    [parts, moduleText, t],
  );
  const [light] = useState(() => chooseLight(qualityChoice(), { renderer: webglRenderer() }, sessionLight.downgraded()));
  const model = useMemo(() => benchModel(state, bench, light, props.expected, itemLabel), [state, bench, light, props.expected, itemLabel]);
  const [mode, setMode] = useState<"3d" | "2d">(() => (webglAvailable() ? "3d" : "2d"));
  const [autoNote, setAutoNote] = useState<"noWebgl" | "slow" | null>(() => (webglAvailable() ? null : "noWebgl"));
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState<{ end: BenchEnd; at: V3 } | null>(null);
  const [hover, setHover] = useState<{ holes: string[]; wires: string[]; items: string[] }>({ holes: [], wires: [], items: [] });
  /** The label by the pointer: a wire's colour (colour is never the only sign) or a hole's row. */
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [sheet, setSheet] = useState<"drawer" | "side" | null>(null);
  const [say, setSay] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<BenchScene | null>(null);
  const surface2d = useRef<Surface>(null);
  const stage = useRef<HTMLDivElement>(null);
  const balloons = useRef(new Map<string, HTMLDivElement>());
  /** Etapa 28.1.2: the part whose polarity (+ and −) shows: hovered, touched or being moved. */
  const [polar, setPolar] = useState<string | null>(null);
  const marksBox = useRef<HTMLDivElement>(null);
  const tipTimer = useRef(0);
  const fps = useRef<FrameWatch>(FRAME_WATCH_START);
  const frameFn = useRef<(waitMs: number) => void>(() => {});
  const overlayRef = useRef<Overlay>(NO_OVERLAY);
  /** Gestures that need no re-render while they last: turning the view, a knob, the object, a press. */
  const gesture = useRef<Exclude<Drag, { kind: "new" | "item" }> | null>(null);

  // the part chosen elsewhere (schematic, parts list) is chosen here too
  const [seen, setSeen] = useState(props.selected);
  if (props.selected !== seen) {
    setSeen(props.selected);
    if (props.selected !== undefined) setSelected(props.selected ? (bench.items.find((i) => i.part === props.selected)?.id ?? null) : null);
  }

  // the warnings beyond a short: shown for the bench as it stood when they were revealed
  const [revealedFor, setRevealedFor] = useState<Bench | null>(null);
  const [seenReveal, setSeenReveal] = useState(props.reveal);
  const running = props.live?.running ?? false;
  const [seenRunning, setSeenRunning] = useState(running);
  if (props.reveal !== seenReveal || running !== seenRunning) {
    setSeenReveal(props.reveal);
    setSeenRunning(running);
    if (props.reveal !== seenReveal || running) setRevealedFor(bench);
  }
  useEffect(() => {
    if (readOnly) return;
    const id = window.setTimeout(() => setRevealedFor(bench), QUIET_MS);
    return () => window.clearTimeout(id);
  }, [bench, readOnly]);
  const revealed = readOnly || props.compact || running || revealedFor === bench;

  const choose = (id: string | null) => {
    setSelected(id);
    const item = id ? bench.items.find((i) => i.id === id) : undefined;
    props.onSelect?.(item?.part ?? null);
  };

  // ---- the 3D scene ------------------------------------------------------------------------------
  useEffect(() => {
    if (mode !== "3d" || !canvas.current) return;
    let alive = true;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    void import("three")
      .then((T) => {
        if (!alive || !canvas.current) return;
        try {
          scene.current = new BenchScene(T, canvas.current, { quality: light, reduce, onFrame: (waitMs) => frameFn.current(waitMs) });
        } catch {
          setMode("2d");
          setAutoNote("noWebgl");
          return;
        }
        if (model) scene.current.setData(model.scene);
        scene.current.setLive(props.live?.scene ?? NO_LIVE);
        scene.current.setOverlay(overlayRef.current);
      })
      .catch(() => {
        setMode("2d");
        setAutoNote("noWebgl");
      });
    return () => {
      alive = false;
      scene.current?.dispose();
      scene.current = null;
    };
    // the scene is made once per mode; data and live go in below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, light]);

  useEffect(() => {
    if (model) scene.current?.setData(model.scene);
  }, [model]);
  useEffect(() => {
    scene.current?.setLive(props.live?.scene ?? NO_LIVE);
  }, [props.live?.scene]);
  const nextFrame = props.live?.frame;
  useEffect(() => {
    if (!nextFrame || mode !== "3d") return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const next = nextFrame();
      if (next) scene.current?.setLive(next);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [nextFrame, mode]);

  const preview = useMemo((): Overlay["preview"] => {
    if (!drag || !model) return null;
    if (drag.kind === "new" && drag.at) {
      const fp = footprintFor(drag.entry);
      const item: BenchItem = { id: "~preview", at: { hole: drag.at }, rot: drag.rot, ...(drag.entry.ohms !== undefined ? { ohms: drag.entry.ohms } : {}) };
      const fit = fitOf(bench, model.ctx, item, fp);
      // the preview needs a footprint the context knows: resistors are known by value; parts by their model
      return { item: drag.entry.ohms !== undefined ? item : { ...item, part: drag.entry.part?.id ?? `~new:${drag.entry.module}` }, ok: fit.ok, legs: fit.legs };
    }
    if (drag.kind === "item" && drag.moved && drag.at) {
      const it = bench.items.find((i) => i.id === drag.id);
      const fp = it ? model.ctx.footprint(it) : null;
      if (!it || !fp) return null;
      const moved: BenchItem = { ...it, at: typeof drag.at === "string" ? { hole: drag.at } : drag.at, rot: drag.rot };
      const fit = fitOf(bench, model.ctx, moved, fp);
      return { item: moved, ok: fit.ok, legs: fit.legs };
    }
    return null;
  }, [drag, bench, model]);

  const overlay: Overlay = useMemo(
    () => ({ ...NO_OVERLAY, holes: hover.holes, wires: hover.wires, items: hover.items, selected, preview, pending: pending?.at ?? null, ghost: props.ghost ?? null }),
    [hover, selected, preview, pending, props.ghost],
  );
  useEffect(() => {
    overlayRef.current = overlay;
    scene.current?.setOverlay(overlay);
  }, [overlay]);

  // ---- slowness watch (frame-watch.ts): frames that can't keep up → the 2D view, with a note ------
  /** The + and − beside the legs of the part whose polarity shows. */
  const markSpots = (): { key: string; at: V3 }[] => {
    if (!polar || !model) return [];
    const item = bench.items.find((i) => i.id === polar);
    const part = item?.part ? parts.get(item.part) : undefined;
    const pol = part ? POLAR[part.module] : undefined;
    const fp = item ? model.ctx.footprint(item) : null;
    if (!item || !pol || !fp) return [];
    const legs = legSpots(item, fp, model.ctx.grid);
    return (["plus", "minus"] as const).flatMap((k) => {
      const l = legs.find((x) => x.name === pol[k]);
      return l ? [{ key: k, at: [l.at[0], l.at[1] + 2, l.at[2]] as V3 }] : [];
    });
  };
  const placeMarks = (s: Surface | null) => {
    for (const { key, at } of markSpots()) {
      const el = marksBox.current?.querySelector<HTMLElement>(`[data-mark="${key}"]`);
      const p = s?.screenOf(at);
      if (!el || !p) continue;
      el.style.setProperty("transform", `translate(${p.x}px, ${p.y}px)`);
      el.style.setProperty("visibility", p.visible ? "visible" : "hidden");
    }
  };
  const onFrame = (waitMs: number) => {
    const w = watchFrame(fps.current, waitMs);
    fps.current = w.next;
    if (w.tooSlow && mode === "3d") {
      fps.current = FRAME_WATCH_START;
      sessionLight.downgrade();
      setMode("2d");
      setAutoNote("slow");
    }
    // balloons follow their parts
    for (const [id, el] of balloons.current) {
      const top = scene.current?.itemTop(id);
      const s = top ? scene.current?.screenOf(top) : null;
      if (!s) continue;
      el.style.setProperty("transform", `translate(${s.x}px, ${s.y}px)`);
      el.style.setProperty("visibility", s.visible ? "visible" : "hidden");
    }
    placeMarks(scene.current);
  };
  useEffect(() => {
    frameFn.current = onFrame;
  });
  useEffect(() => {
    placeMarks(mode === "3d" ? scene.current : surface2d.current);
    if (polar) scene.current?.invalidate();
  });
  useEffect(() => {
    if (mode !== "2d") return;
    for (const [id, el] of balloons.current) {
      const item = bench.items.find((i) => i.id === id);
      const fp = item && model ? model.ctx.footprint(item) : null;
      if (!item || !fp || !model) continue;
      const at: V3 = "table" in item.at ? [item.at.table[0], 0, item.at.table[1] - fp.size[2] / 2] : [model.ctx.grid.holes.get(item.at.hole)?.[0] ?? 0, 0, (model.ctx.grid.holes.get(item.at.hole)?.[1] ?? 0) - 4];
      const s = surface2d.current?.screenOf(at);
      if (s) el.style.setProperty("transform", `translate(${s.x}px, ${s.y}px)`);
    }
  });

  const onCamera = (e: React.MouseEvent<HTMLButtonElement>) => scene.current?.view((e.currentTarget.dataset["view"] ?? "iso") as CameraView);
  const surface = (): Surface | null => (mode === "3d" ? scene.current : surface2d.current);

  // ---- picking, hover ----------------------------------------------------------------------------
  /** What a tip says about the thing under the pointer or the finger (null: nothing to say). */
  const tipFor = (p: Pick | null): string | null => {
    if (!p || !model) return null;
    if (p.kind === "wire") {
      const w = bench.wires.find((x) => x.id === p.wire);
      return w ? t("wire.tip", { color: t(`wireColor.${w.color}`) }) : null;
    }
    if (p.kind === "item") {
      const control = props.live?.running ? p.control : undefined;
      if (control) return t(`touch.${control}`, { cm: props.live?.scene.cm.get(p.item) ?? 100 });
      const item = bench.items.find((i) => i.id === p.item);
      if (!item) return null;
      if (item.ohms !== undefined) {
        const b = bandsOf(item.ohms);
        return b ? t("resistorTip", { value: ohmsText(item.ohms), bands: b.map((c) => t(`band.${c}`)).join(", ") }) : t("resistor", { value: ohmsText(item.ohms) });
      }
      const part = item.part ? parts.get(item.part) : undefined;
      if (part && POLAR[part.module]) return t(part.module === "led" ? "polarTip.led" : "polarTip.buzzer-active", { part: itemLabel(item) });
      return itemLabel(item);
    }
    if (p.kind === "board") return model.ctx.boardPins.find((b) => b.id === p.pin)?.label ?? null;
    if (p.kind === "hole") {
      // a hole under a part's body (a resistor lies over the holes between its legs): the part
      const under = itemOver(p.hole);
      return under ? tipFor({ kind: "item", item: under, at: p.at }) : holeText(p.hole);
    }
    if (p.kind === "leg") return pinName(p.pin);
    return null;
  };
  /** The plugged part whose body covers a hole (between its legs), if any. */
  const itemOver = (hole: string): string | null => {
    if (!model) return null;
    const at = model.ctx.grid.holes.get(hole);
    if (!at) return null;
    for (const item of bench.items) {
      const fp = "hole" in item.at ? model.ctx.footprint(item) : null;
      if (!fp) continue;
      const legs = legSpots(item, fp, model.ctx.grid);
      const xs = legs.map((l) => l.at[0]);
      const zs = legs.map((l) => l.at[2]);
      const pad = 0.6;
      const inside = at[0] >= Math.min(...xs) - pad && at[0] <= Math.max(...xs) + pad && at[1] >= Math.min(...zs) - pad && at[1] <= Math.max(...zs) + pad;
      if (inside && !legs.some((l) => l.hole === hole)) return item.id;
    }
    return null;
  };
  const polarOf = (p: Pick | null): string | null => {
    const id = p?.kind === "item" ? p.item : p?.kind === "hole" ? itemOver(p.hole) : null;
    if (!id) return null;
    const item = bench.items.find((i) => i.id === id);
    const part = item?.part ? parts.get(item.part) : undefined;
    return part && POLAR[part.module] ? item!.id : null;
  };
  /** A tip for a finger: there is no hover, so a touch shows it and it closes by itself. */
  const touchTip = (e: React.PointerEvent, p: Pick | null) => {
    const text = tipFor(p);
    const r = stage.current?.getBoundingClientRect();
    window.clearTimeout(tipTimer.current);
    setTip(text && r ? { x: e.clientX - r.left, y: e.clientY - r.top, text } : null);
    setPolar(polarOf(p));
    tipTimer.current = window.setTimeout(() => {
      setTip(null);
      setPolar(null);
    }, TOUCH_TIP_MS);
  };
  const netHover = (p: Pick | null) => {
    if (!model || !p) return setHover({ holes: [], wires: [], items: [] });
    const g = model.ctx.grid;
    if (p.kind === "hole") {
      const group = g.group.get(p.hole);
      return setHover({ holes: group ? [...(g.groups.get(group) ?? [])] : [], wires: [], items: [] });
    }
    let key: string | null = null;
    if (p.kind === "board") key = endNode({ board: p.pin }, model.ctx);
    if (p.kind === "leg") key = legKey(p.item, p.pin);
    if (p.kind === "wire") {
      const w = bench.wires.find((x) => x.id === p.wire);
      key = w ? endNode(w.a, model.ctx) : null;
    }
    if (!key) return setHover({ holes: [], wires: [], items: p.kind === "item" ? [p.item] : [] });
    const net = new Set(benchGraph(bench, model.ctx).net(key));
    const holes = [...net].filter((k) => k.startsWith("h:")).flatMap((k) => [...(g.groups.get(k.slice(2)) ?? [])]);
    const wires = bench.wires.filter((w) => [w.a, w.b].some((e) => net.has(endNode(e, model.ctx) ?? ""))).map((w) => w.id);
    const items = [...new Set([...net].filter((k) => k.startsWith("p:")).map((k) => k.split(":")[1]!))];
    setHover({ holes, wires, items });
  };

  const commit = (next: Bench, message?: string) => {
    props.onBench(next);
    if (message) setSay(message);
  };

  const wireTo = (p: Pick) => {
    if (!model || readOnly) return;
    const end = pickEnd(p);
    if (!end) return;
    if (!pending) {
      setPending({ end, at: p.at });
      setSay(t("wire.started"));
      return;
    }
    const r = addWire(bench, model.ctx, pending.end, end);
    setPending(null);
    if (r) commit(r.bench, t("wire.done", { color: t(`wireColor.${r.wire.color}`) }));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const s = surface();
    if (!s || !model) return;
    const p = s.pick(e.clientX, e.clientY);
    if (e.pointerType !== "mouse") touchTip(e, p);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      // a pointer the browser does not track (a synthetic event): the moves still arrive
    }
    const live = props.live?.running ? props.live : undefined;
    if (p?.kind === "item") {
      const item = bench.items.find((i) => i.id === p.item);
      if (live && p.control === "cap") {
        live.onPress(p.item, true);
        gesture.current = { kind: "press", item: p.item, pointer: e.pointerId };
        return;
      }
      if (live && p.control === "knob") {
        gesture.current = { kind: "knob", item: p.item, y: e.clientY, start: live.scene.knobs.get(p.item) ?? 0.5, pointer: e.pointerId };
        return;
      }
      if (live && p.control === "key" && p.key !== undefined) return live.onKey(p.item, p.key);
      if (live && p.control === "switch") return live.onSwitch(p.item);
      if (live && p.control === "object") {
        gesture.current = { kind: "object", item: p.item, pointer: e.pointerId };
        return;
      }
      if (!readOnly && item) {
        choose(item.id);
        if (polarOf(p)) setPolar(item.id);
        return setDrag({ kind: "item", id: item.id, rot: item.rot, at: null, moved: false, x: e.clientX, y: e.clientY, pointer: e.pointerId, grab: p.at });
      }
      choose(p.item);
      return;
    }
    if (p?.kind === "wire") {
      choose(p.wire);
      return;
    }
    if (p && (p.kind === "hole" || p.kind === "board" || p.kind === "leg")) {
      wireTo(p);
      return;
    }
    gesture.current = { kind: "orbit", x: e.clientX, y: e.clientY, moved: false, pointer: e.pointerId };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = surface();
    if (!s || !model) return;
    const g = gesture.current;
    if (g?.kind === "orbit") {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) g.moved = true;
      if (mode === "3d") scene.current?.orbit(dx, dy);
      g.x = e.clientX;
      g.y = e.clientY;
      return;
    }
    if (g?.kind === "knob") {
      const v = Math.max(0, Math.min(1, g.start + (g.y - e.clientY) / 150));
      props.live?.onKnob(g.item, v);
      return;
    }
    if (g?.kind === "object") {
      const at = s.planeAt(e.clientX, e.clientY, 0);
      const cm = at && mode === "3d" ? scene.current?.distanceFor(g.item, at) : null;
      if (cm) props.live?.onCm(g.item, cm);
      return;
    }
    if (!drag) {
      if (e.pointerType === "mouse" && !g) {
        const p = s.pick(e.clientX, e.clientY);
        netHover(p);
        const r = stage.current?.getBoundingClientRect();
        const text = tipFor(p);
        setPolar(polarOf(p));
        setTip(text && r ? { x: e.clientX - r.left, y: e.clientY - r.top, text } : null);
      }
      return;
    }
    if (drag.kind === "new" || drag.kind === "item") moveDrag(e.clientX, e.clientY);
  };

  const moveDrag = (x: number, y: number) => {
    const s = surface();
    if (!s || !model || !drag) return;
    if (drag.kind === "item" && !drag.moved && Math.hypot(x - drag.x, y - drag.y) < 5) return;
    const at = s.planeAt(x, y, model.ctx.grid.top);
    if (!at) return;
    if (drag.kind === "new") {
      const fp = footprintFor(drag.entry);
      const probe: BenchItem = {
        id: "~probe",
        rot: drag.rot,
        at: { table: [0, 0] },
        ...(drag.entry.part ? { part: drag.entry.part.id } : {}),
        ...(drag.entry.ohms !== undefined ? { ohms: drag.entry.ohms } : {}),
      };
      setDrag({ ...drag, ...fitting(probe, fp, drag.rot, at[0], at[2]) });
    } else if (drag.kind === "item") {
      const item = bench.items.find((i) => i.id === drag.id);
      const fp = item ? model.ctx.footprint(item) : null;
      if (!item || !fp) return;
      if ("table" in item.at) setDrag({ ...drag, moved: true, at: { table: [Math.round(at[0]), Math.round(at[2])] } });
      else setDrag({ ...drag, moved: true, ...fitting(item, fp, drag.rot, at[0], at[2]) });
    }
  };

  /** Etapa 28.1.7: where a dragged part would go, and turned how (domain/bench/edit.ts dropSpot). */
  const fitting = (item: BenchItem, fp: Footprint, rot: number, x: number, z: number): { at: string | null; rot: number } =>
    model ? dropSpot(bench, model.ctx, item, fp, rot, x, z, props.ghost ?? null) : { at: null, rot };

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (g?.kind === "press") props.live?.onPress(g.item, false);
    if (g?.kind === "orbit" && !g.moved) {
      // a click on the table: nothing chosen, no wire half drawn
      setPending(null);
      choose(null);
      const p = surface()?.pick(e.clientX, e.clientY);
      if (p && p.kind !== "table" && mode === "3d") scene.current?.focus(p.at);
    }
    const d = drag;
    // a part from the drawer is dropped by the window's listener (it began outside the bench)
    if (!d || d.kind === "new" || !model) return;
    setDrag(null);
    if (d.kind === "item" && d.moved && d.at) {
      const to = typeof d.at === "string" ? { hole: d.at } : d.at;
      if (preview?.ok) commit(moveItem(bench, model.ctx, d.id, to, d.rot), t("moved"));
      else setSay(t("cannotPlace"));
    }
  };

  const dropNew = (d: Extract<Drag, { kind: "new" }>) => {
    if (!model || !d.at) return;
    if (!preview?.ok) return setSay(t("cannotPlace"));
    place(d.entry, { hole: d.at }, d.rot);
  };

  const place = (entry: DrawerEntry, at: BenchItem["at"], rot: number) => {
    if (!model) return;
    if (entry.part) commit(placeItem(bench, { id: entry.part.id, part: entry.part.id, at, rot }), t("placed", { part: itemLabel({ id: entry.part.id, part: entry.part.id, at, rot }) }));
    else if (entry.ohms !== undefined) commit(placeItem(bench, { id: newItemId(bench, "r"), ohms: entry.ohms, at, rot }), t("placed", { part: t("resistor", { value: ohmsText(entry.ohms) }) }));
    else if (entry.module) {
      props.onPlaceNew?.(entry.module, { at, rot });
      setSay(t("placed", { part: moduleText.name(entry.module) }));
    }
  };

  /** Place without dragging: at the first free spot (keyboard, a tap on a phone). */
  const placeFirst = (entry: DrawerEntry) => {
    if (!model) return;
    const fp = footprintFor(entry);
    const probe: BenchItem = { id: "~probe", rot: 0, at: { table: [0, 0] }, ...(entry.part ? { part: entry.part.id } : {}), ...(entry.ohms !== undefined ? { ohms: entry.ohms } : {}) };
    // Etapa 28.1.7: in a guided build, where the blue ghost of this part is (a tap on a tablet)
    const ghost = props.ghost?.items.find((g) => "hole" in g.at && (g.part ?? null) === (probe.part ?? null) && g.ohms === probe.ohms);
    if (ghost && fitOf(bench, model.ctx, { ...probe, at: ghost.at, rot: ghost.rot }, fp).ok) return place(entry, ghost.at, ghost.rot);
    const spot = firstFit(bench, model.ctx, probe, fp);
    if (spot) place(entry, spot.at, spot.rot);
  };

  // drags from the drawer: the pointer leaves the drawer and moves over the bench
  useEffect(() => {
    if (drag?.kind !== "new") return;
    const move = (e: PointerEvent) => moveDrag(e.clientX, e.clientY);
    const up = (e: PointerEvent) => {
      const over = stage.current?.getBoundingClientRect();
      const inside = over && e.clientX >= over.left && e.clientX <= over.right && e.clientY >= over.top && e.clientY <= over.bottom;
      const d = drag;
      setDrag(null);
      if (inside) dropNew(d);
    };
    // R and Escape while dragging from the drawer: the focus is on the drawer, not on the bench
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        setDrag({ ...drag, rot: (drag.rot + 1) % 4 });
      } else if (e.key === "Escape") setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", key);
    };
  });

  // R and Escape while dragging a part already on the bench, wherever the focus is
  useEffect(() => {
    if (drag?.kind !== "item") return;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        setDrag({ ...drag, rot: (drag.rot + 1) % 4 });
      } else if (e.key === "Escape") setDrag(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // ---- keys: R turns, Delete deletes, Escape lets go, Ctrl+Z / Ctrl+Y ----------------------------
  const rotate = () => {
    if (drag && (drag.kind === "new" || drag.kind === "item")) {
      setDrag({ ...drag, rot: (drag.rot + 1) % 4 });
      return;
    }
    const item = selected ? bench.items.find((i) => i.id === selected) : undefined;
    if (!item || !model || readOnly) return;
    const fp = model.ctx.footprint(item);
    if (!fp) return;
    const turned = { ...item, rot: (item.rot + 1) % 4 };
    if (fitOf(bench, model.ctx, turned, fp).ok) commit(moveItem(bench, model.ctx, item.id, item.at, turned.rot), t("rotated"));
    else setSay(t("cannotPlace"));
  };
  const remove = () => {
    if (!selected || readOnly) return;
    if (bench.items.some((i) => i.id === selected)) commit(deleteItem(bench, selected), t("deleted"));
    else if (bench.wires.some((w) => w.id === selected)) commit(deleteWire(bench, selected), t("wire.deleted"));
    choose(null);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("select, input, textarea")) return;
    if (e.key === "r" || e.key === "R") {
      e.preventDefault();
      rotate();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove();
    } else if (e.key === "Escape") {
      setPending(null);
      setDrag(null);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) props.history?.redo();
      else props.history?.undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      props.history?.redo();
    }
  };

  if (!model) return <p className={styles.note}>{t("noBench")}</p>;

  const selItem = selected ? bench.items.find((i) => i.id === selected) : undefined;
  const selWire = selected ? bench.wires.find((w) => w.id === selected) : undefined;
  const selPart = selItem?.part ? parts.get(selItem.part) : undefined;
  const warnings = revealed ? model.warnings : model.warnings.filter((w) => w.kind === "short");
  const waiting = !revealed && model.warnings.length > warnings.length;
  const byItem = new Map<string, BenchWarning[]>();
  for (const w of warnings) if ("item" in w) byItem.set(w.item, [...(byItem.get(w.item) ?? []), w]);

  const warnText = (w: BenchWarning): string => {
    const item = "item" in w ? bench.items.find((i) => i.id === w.item) : undefined;
    const part = item ? itemLabel(item) : "";
    switch (w.kind) {
      case "noResistor":
        return t("warn.noResistor", { part });
      case "ledReversed":
        return t("warn.ledReversed");
      case "short":
        return t("warn.short");
      case "offHole":
        return t("warn.offHole", { part, pin: pinName(w.pin) });
      case "buttonSameRow":
        return t("warn.buttonSameRow");
      case "unconnected":
        return t("warn.unconnected", { part, pin: pinName(w.pin) });
      case "noBoardPin":
        return t("warn.noBoardPin", { part, pin: pinName(w.pin) });
      case "noSupply":
        return t("warn.noSupply", { part, pin: pinName(w.pin) });
      case "noGround":
        return t("warn.noGround", { part, pin: pinName(w.pin) });
      case "boardPinFree":
        return t("warn.boardPinFree", { pin: w.pin });
      case "batteryToBoard":
        return t("warn.batteryToBoard", { pin: w.pin });
      case "motorFromBoard":
        return t("warn.motorFromBoard", { part, pin: w.pin });
      case "batteryShort":
      case "noCommonGround":
      case "motorFromPin":
      case "noMotorSupply":
        return t(`warn.${w.kind}`, { part });
    }
  };
  const reality = (w: BenchWarning): string | null => {
    switch (w.kind) {
      case "noResistor":
      case "ledReversed":
      case "short":
      case "buttonSameRow":
      case "batteryToBoard":
      case "batteryShort":
      case "noCommonGround":
      case "motorFromPin":
      case "motorFromBoard":
      case "noMotorSupply":
        return t(`reality.${w.kind}`);
      case "noGround":
      case "noSupply":
        return t("reality.noPower");
      default:
        return null;
    }
  };
  function holeText(hole: string): string {
    const rail = model?.ctx.grid.rails.find((r) => hole.startsWith(r.id));
    if (rail) return t(`rail.${rail.sign === "+" ? "plus" : "minus"}`, { side: rail.side === "top" ? t("rail.top") : t("rail.bottom") });
    const rc = holeRowCol(hole);
    return rc ? t("abcde".includes(rc.row) ? "rowTop" : "rowBottom", { col: rc.col }) : hole;
  }
  function pinName(pin: string): string {
    return t(`pin.${pin}` as "pin.ANODE", { defaultValue: pin });
  }

  const ends = wireEnds(
    bench,
    model.ctx,
    (item, pin) => `${itemLabel(item)} · ${pinName(pin)}`,
    (col, half) => t(half === "top" ? "rowTop" : "rowBottom", { col }),
    (id) => t(`rail.${id.endsWith("+") ? "plus" : "minus"}`, { side: id.startsWith("T") ? t("rail.top") : t("rail.bottom") }),
  );

  const drawer = props.drawer ?? [];
  const cameraButtons: { view: CameraView; label: string }[] = [
    { view: "iso", label: t("camera.iso") },
    { view: "top", label: t("camera.top") },
    { view: "front", label: t("camera.front") },
    { view: "fit", label: t("camera.fit") },
  ];

  const drawerPanel = drawer.length && !readOnly ? (
    <section className={`${styles.drawer} ${sheet === "drawer" ? styles.sheetOpen : ""}`} aria-label={t("drawer.title")}>
      <h3>{t("drawer.title")}</h3>
      <p className={styles.hint}>{t("drawer.hint")}</p>
      <ul>
        {drawer.map((entry) => {
          const name = entry.part ? itemLabel({ id: entry.part.id, part: entry.part.id, at: { table: [0, 0] }, rot: 0 }) : entry.ohms !== undefined ? t("resistor", { value: ohmsText(entry.ohms) }) : moduleText.name(entry.module ?? "");
          const img = drawerImage(entry);
          return (
            <li key={entry.key}>
              <button
                type="button"
                className={styles.card}
                aria-label={t("drawer.place", { part: name })}
                onPointerDown={(e) => {
                  if (e.pointerType !== "mouse") return;
                  e.preventDefault();
                  setDrag({ kind: "new", entry, rot: 0, at: null, pointer: e.pointerId });
                  setSheet(null);
                }}
                onClick={(e) => {
                  // a click without a drag (keyboard, touch): the first free place
                  if (e.detail === 0 || (e.nativeEvent as PointerEvent).pointerType !== "mouse") placeFirst(entry);
                }}
              >
                {img ? <img src={img} alt="" width={56} height={56} loading="lazy" /> : <span className={styles.noImg} aria-hidden="true" />}
                <span>{name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  ) : null;

  const sidePanel = props.compact ? null : (
    <aside className={`${styles.side} ${sheet === "side" ? styles.sheetOpen : ""}`} aria-label={t("side.title")}>
      <h3>{t("warnings.title")}</h3>
      {warnings.length ? (
        <ul className={styles.warnings}>
          {warnings.map((w, i) => {
            const why = reality(w);
            return (
              <li key={`${w.kind}-${"item" in w ? w.item : ""}-${"pin" in w ? w.pin : ""}-${i}`}>
                <button type="button" className={styles.warnLink} onClick={() => "item" in w && choose(w.item)}>
                  {warnText(w)}
                </button>
                {why ? (
                  <details>
                    <summary>{t("reality.title")}</summary>
                    <p>{why}</p>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : waiting ? (
        <p className={styles.note}>{t("warnings.later")}</p>
      ) : (
        <p className={styles.ok}>{t("warnings.none")}</p>
      )}
      <h3>{t("props.title")}</h3>
      {selItem ? (
        <div className={styles.props}>
          <p>
            <strong>{itemLabel(selItem)}</strong>
          </p>
          {selItem.ohms !== undefined && !readOnly ? (
            <label className={styles.field}>
              <span>{t("props.ohms")}</span>
              <select value={selItem.ohms} onChange={(e) => commit({ ...bench, items: bench.items.map((i) => (i.id === selItem.id ? { ...i, ohms: Number(e.target.value) } : i)) })}>
                {[220, 330, 1000, 10000].map((v) => (
                  <option key={v} value={v}>
                    {ohmsText(v)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {selPart?.module === "led" && props.onPartOption && !readOnly ? (
            <label className={styles.field}>
              <span>{t("props.ledColor")}</span>
              <select value={selPart.options?.color ?? "red"} onChange={(e) => props.onPartOption?.(selPart.id, { color: e.target.value as "red" })}>
                {(["red", "green", "yellow", "blue", "white"] as const).map((c) => (
                  <option key={c} value={c}>
                    {t(`color.${c}`)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {!readOnly ? (
            <div className={styles.row}>
              <button type="button" onClick={rotate}>
                {t("rotate")}
              </button>
              <button type="button" onClick={remove}>
                {t("delete")}
              </button>
            </div>
          ) : null}
        </div>
      ) : selWire ? (
        <div className={styles.props}>
          <p>
            <strong>{t("wire.title")}</strong> <span className={styles.swatch} data-color={selWire.color} /> {t(`wireColor.${selWire.color}`)}
          </p>
          {!readOnly ? (
            <>
              <label className={styles.field}>
                <span>{t("props.wireColor")}</span>
                <select value={selWire.color} onChange={(e) => commit({ ...bench, wires: bench.wires.map((w) => (w.id === selWire.id ? { ...w, color: e.target.value as WireColor } : w)) })}>
                  {WIRE_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {t(`wireColor.${c}`)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={remove}>
                {t("delete")}
              </button>
            </>
          ) : null}
        </div>
      ) : (
        <p className={styles.hint}>{t("props.none")}</p>
      )}
      {!readOnly ? (
        <form
          className={styles.keyWire}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const a = ends.find((x) => x.key === f.get("from"));
            const b = ends.find((x) => x.key === f.get("to"));
            if (!a || !b) return;
            const r = addWire(bench, model.ctx, a.end, b.end);
            if (r) commit(r.bench, t("wire.done", { color: t(`wireColor.${r.wire.color}`) }));
          }}
        >
          <h3>{t("keyWire.title")}</h3>
          <label className={styles.field}>
            <span>{t("keyWire.from")}</span>
            <select name="from">
              {ends.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span>{t("keyWire.to")}</span>
            <select name="to">
              {ends.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">{t("keyWire.connect")}</button>
        </form>
      ) : null}
      {props.children}
    </aside>
  );

  return (
    <div className={`${styles.editor} ${props.readOnly ? styles.readOnly : ""} ${props.compact ? styles.compact : ""}`}>
      {props.compact ? null : drawerPanel}
      <div className={styles.center}>
        <div className={styles.toolbar} role="toolbar" aria-label={t("toolbar")} onKeyDown={onKeyDown}>
          {mode === "3d"
            ? cameraButtons.map((b) => (
                <button key={b.view} type="button" data-view={b.view} onClick={onCamera}>
                  {b.label}
                </button>
              ))
            : null}
          <button type="button" aria-pressed={mode === "2d"} onClick={() => setMode(mode === "3d" ? "2d" : "3d")} disabled={mode === "2d" && !webglAvailable()}>
            {mode === "3d" ? t("view2d") : t("view3d")}
          </button>
          {!readOnly ? (
            <>
              <button type="button" onClick={rotate} disabled={!selItem && !(drag && (drag.kind === "new" || drag.kind === "item"))} aria-keyshortcuts="R">
                {t("rotate")}
              </button>
              <button type="button" onClick={remove} disabled={!selected} aria-keyshortcuts="Delete">
                {t("delete")}
              </button>
              {props.history ? (
                <>
                  <button type="button" onClick={props.history.undo} disabled={!props.history.canUndo} aria-keyshortcuts="Control+Z">
                    {t("undo")}
                  </button>
                  <button type="button" onClick={props.history.redo} disabled={!props.history.canRedo} aria-keyshortcuts="Control+Y">
                    {t("redo")}
                  </button>
                </>
              ) : null}
              {props.onTidy ? (
                <button type="button" onClick={props.onTidy}>
                  {t("tidy")}
                </button>
              ) : null}
            </>
          ) : null}
          {!props.compact ? (
            <span className={styles.sheetButtons}>
              {drawerPanel ? (
                <button type="button" aria-expanded={sheet === "drawer"} onClick={() => setSheet(sheet === "drawer" ? null : "drawer")}>
                  {t("drawer.title")}
                </button>
              ) : null}
              <button type="button" aria-expanded={sheet === "side"} onClick={() => setSheet(sheet === "side" ? null : "side")}>
                {t("warnings.short", { count: warnings.length })}
              </button>
            </span>
          ) : null}
        </div>
        {autoNote ? (
          <p className={styles.note} role="status">
            {t(autoNote === "slow" ? "auto2d.slow" : "auto2d.noWebgl")}
          </p>
        ) : null}
        {/* A pointer surface (role application) with its own keys: R turns, Delete deletes, Ctrl+Z undoes. */}
        {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
        <div
          ref={stage}
          className={styles.stage}
          role="application"
          aria-roledescription={t("title")}
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- focusable so keyboard users can rotate, delete and undo
          tabIndex={0}
          onKeyDown={onKeyDown}
          aria-label={props.title}
          aria-describedby={undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={(e) => {
            // a finger «leaves» when it lifts: its balloon closes by itself (TOUCH_TIP_MS)
            if (e.pointerType === "mouse") {
              setTip(null);
              setPolar(null);
            }
            if (!drag && !gesture.current) setHover({ holes: [], wires: [], items: [] });
          }}
          onWheel={(e) => mode === "3d" && scene.current?.zoom(e.deltaY > 0 ? 1.1 : 0.9)}
          data-mode={mode}
        >
          {mode === "3d" ? (
            <canvas ref={canvas} className={styles.canvas} role="img" aria-label={props.title} />
          ) : (
            <Bench2d
              ref={surface2d}
              bench={bench}
              ctx={model.ctx}
              boardSpots={model.scene.boardSpots}
              boardAt={model.scene.boardAt}
              boardSize={model.scene.boardSize}
              live={props.live?.scene ?? NO_LIVE}
              overlay={overlay}
              label={(id) => {
                const item = bench.items.find((i) => i.id === id);
                return item ? itemLabel(item) : id;
              }}
              wireLabel={(c) => t("wire.tip", { color: t(`wireColor.${c as WireColor}`) })}
              title={props.title}
            />
          )}
          {[...byItem].map(([id, ws]) => (
            <div
              key={id}
              className={styles.balloon}
              ref={(el) => {
                if (el) balloons.current.set(id, el);
                else balloons.current.delete(id);
              }}
            >
              {warnText(ws[0]!)}
            </div>
          ))}
          <div ref={marksBox} aria-hidden="true">
            {polar
              ? (["plus", "minus"] as const).map((k) => (
                  <span key={k} data-mark={k} className={`${styles.mark} ${k === "plus" ? styles.markPlus : styles.markMinus}`}>
                    {k === "plus" ? "+" : "−"}
                  </span>
                ))
              : null}
          </div>
          {pending ? <p className={styles.pending}>{t("wire.pending")}</p> : null}
          {tip ? (
            <span className={styles.tip} style={{ transform: `translate(${tip.x + 12}px, ${tip.y + 12}px)` }}>
              {tip.text}
            </span>
          ) : null}
        </div>
        <p className={styles.visuallyHidden} role="status" aria-live="polite">
          {say}
        </p>
      </div>
      {sidePanel}
    </div>
  );
}

export function ohmsText(ohms: number): string {
  return ohms >= 1000 ? `${ohms / 1000} kΩ` : `${ohms} Ω`;
}

export { holeRowCol };
