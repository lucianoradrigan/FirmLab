import { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { BAND_HEX, bandsOf } from "@/domain/bench/bands";
import type { BenchCtx } from "@/domain/bench/connect";
import { legSpots, type V3 } from "@/domain/bench/geometry";
import type { Bench, BenchEnd } from "@/domain/bench/model";
import { SOURCE_PINS } from "@/domain/bench/pins";
import type { ShaftLive } from "@/domain/parts/scene-live";
import { type Overlay, type Pick, type SceneLive, WIRE_HEX } from "./scene";
import styles from "./Bench.module.css";

// Etapa 28B.7: the same bench seen from above, in SVG, for a computer without WebGL or too slow
// for the 3D. The same picks as the 3D (holes, board pins, legs, parts, wires), so placing and
// wiring work the same; what the simulation does shows as colours and short texts.

export interface Surface {
  pick(clientX: number, clientY: number): Pick | null;
  planeAt(clientX: number, clientY: number, y: number): V3 | null;
  screenOf(at: V3): { x: number; y: number; visible: boolean };
}

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export const Bench2d = forwardRef<
  Surface,
  {
    readonly bench: Bench;
    readonly ctx: BenchCtx;
    readonly boardSpots: ReadonlyMap<string, V3>;
    readonly boardAt: V3;
    readonly boardSize: readonly [number, number];
    readonly live: SceneLive;
    readonly overlay: Overlay;
    readonly label: (item: string) => string;
    readonly wireLabel: (color: string) => string;
    readonly title: string;
  }
>(function Bench2d(p, ref) {
  const { t } = useTranslation("bench");
  const svg = useRef<SVGSVGElement>(null);
  const g = p.ctx.grid;
  const holes = useMemo(() => [...g.holes], [g]);
  const box = useMemo(() => {
    const xs = holes.map(([, h]) => h[0]);
    const zs = holes.map(([, h]) => h[1]);
    let x0 = Math.min(p.boardAt[0] - p.boardSize[0] / 2, ...xs) - 8;
    let x1 = Math.max(...xs) + 8;
    const z0 = Math.min(p.boardAt[2] - p.boardSize[1] / 2, ...zs) - 8;
    let z1 = Math.max(p.boardAt[2] + p.boardSize[1] / 2, ...zs) + 8;
    for (const item of p.bench.items)
      if ("table" in item.at) {
        const fp = p.ctx.footprint(item);
        const half = fp ? Math.max(fp.size[0], fp.size[2]) / 2 + 4 : 20;
        x0 = Math.min(x0, item.at.table[0] - half);
        x1 = Math.max(x1, item.at.table[0] + half);
        z1 = Math.max(z1, item.at.table[1] + half);
      }
    return { x0, z0, w: x1 - x0, h: z1 - z0 };
  }, [holes, p.bench.items, p.ctx, p.boardAt, p.boardSize]);

  const items = p.bench.items.flatMap((item) => {
    const fp = p.ctx.footprint(item);
    if (!fp) return [];
    const legs = legSpots(item, fp, g);
    const xs = legs.map((l) => l.at[0]);
    const zs = legs.map((l) => l.at[2]);
    const pad = "table" in item.at ? Math.max(4, Math.min(fp.size[0], fp.size[2]) / 2) : 1.2;
    let x0 = Math.min(...xs) - pad;
    let x1 = Math.max(...xs) + pad;
    let z0 = Math.min(...zs) - pad;
    let z1 = Math.max(...zs) + pad;
    if ("table" in item.at) {
      const r = ((item.rot % 4) + 4) % 4;
      const [w, d] = r % 2 ? [fp.size[2], fp.size[0]] : [fp.size[0], fp.size[2]];
      x0 = Math.min(x0, item.at.table[0] - w / 2);
      x1 = Math.max(x1, item.at.table[0] + w / 2);
      z0 = Math.min(z0, item.at.table[1] - d / 2);
      z1 = Math.max(z1, item.at.table[1] + d / 2);
    }
    return [{ item, legs, x0, x1, z0, z1 }];
  });

  const endAt = (e: BenchEnd): V3 | null => {
    if ("hole" in e) {
      const h = g.holes.get(e.hole);
      return h ? [h[0], g.top, h[1]] : null;
    }
    if ("board" in e) return p.boardSpots.get(e.board) ?? null;
    return items.find((i) => i.item.id === e.item)?.legs.find((l) => l.name === e.pin)?.at ?? null;
  };
  const wires = p.bench.wires.flatMap((w) => {
    const a = endAt(w.a);
    const b = endAt(w.b);
    if (!a || !b) return [];
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[2] + b[2]) / 2 - Math.min(12, Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.15);
    return [{ w, a, b, mx, mz }];
  });

  const toMm = (clientX: number, clientY: number): V3 | null => {
    const el = svg.current;
    const m = el?.getScreenCTM?.();
    if (!el || !m) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return [pt.x, 0, pt.y];
  };

  useImperativeHandle(ref, () => ({
    planeAt: (x, y, level) => {
      const at = toMm(x, y);
      return at ? [at[0], level, at[2]] : null;
    },
    screenOf: (at) => {
      const el = svg.current;
      const m = el?.getScreenCTM?.();
      const r = el?.getBoundingClientRect();
      if (!el || !m || !r) return { x: 0, y: 0, visible: false };
      const pt = new DOMPoint(at[0], at[2]).matrixTransform(m);
      return { x: pt.x - r.left, y: pt.y - r.top, visible: true };
    },
    pick: (x, y) => {
      const at = toMm(x, y);
      if (!at) return null;
      const [px, , pz] = at;
      for (const it of items)
        if ("table" in it.item.at)
          for (const l of it.legs) if (Math.hypot(l.at[0] - px, l.at[2] - pz) < 2) return { kind: "leg", item: it.item.id, pin: l.name, at: l.at };
      let bestHole: string | null = null;
      let bd = 1.4 ** 2;
      for (const [name, [hx, hz]] of holes) {
        const d = (hx - px) ** 2 + (hz - pz) ** 2;
        if (d < bd) {
          bd = d;
          bestHole = name;
        }
      }
      // Etapa 28.1.7: a part you work with your finger (a button, a knob, a keypad) owns the holes
      // its body covers: a tap or a drag on it reaches the control, not a free hole underneath
      const controlOf = (it: (typeof items)[number]) => {
        const model = p.ctx.footprint(it.item)?.model;
        return model === "button" ? "cap" : model === "potentiometer" ? "knob" : model && /keypad/.test(model) ? "key" : SOURCE_PINS[model ?? ""] ? "switch" : undefined;
      };
      const onControl = [...items].reverse().find((it) => controlOf(it) && px >= it.x0 && px <= it.x1 && pz >= it.z0 && pz <= it.z1);
      if (onControl) {
        const control = controlOf(onControl)!;
        return { kind: "item", item: onControl.item.id, at, control, ...(control === "key" ? { key: keyIndex(onControl, px, pz) } : {}) };
      }
      // a free hole right under the pointer comes first (wiring next to a part), then wires, then
      // the part whose body is under the pointer, then a hole a little farther
      if (bestHole && bd < 0.8 ** 2) {
        const [hx, hz] = g.holes.get(bestHole)!;
        return { kind: "hole", hole: bestHole, at: [hx, g.top, hz] };
      }
      let nearPin: string | null = null;
      let np = 1.2 ** 2;
      for (const [id, s] of p.boardSpots) {
        if (!p.ctx.boardPins.some((b) => b.id === id && b.kind !== "other")) continue;
        const d = (s[0] - px) ** 2 + (s[2] - pz) ** 2;
        if (d < np) {
          np = d;
          nearPin = id;
        }
      }
      if (nearPin) return { kind: "board", pin: nearPin, at: p.boardSpots.get(nearPin)! };
      for (const wv of wires) {
        for (let t = 0.08; t <= 0.92; t += 0.04) {
          const qx = (1 - t) ** 2 * wv.a[0] + 2 * (1 - t) * t * wv.mx + t ** 2 * wv.b[0];
          const qz = (1 - t) ** 2 * wv.a[2] + 2 * (1 - t) * t * wv.mz + t ** 2 * wv.b[2];
          if (Math.hypot(qx - px, qz - pz) < 0.9) return { kind: "wire", wire: wv.w.id, at };
        }
      }
      const onItem = [...items].reverse().find((it) => px >= it.x0 && px <= it.x1 && pz >= it.z0 && pz <= it.z1);
      if (onItem) {
        const id = onItem.item.id;
        const fp = p.ctx.footprint(onItem.item);
        const control = fp?.model === "button" ? "cap" : fp?.model === "potentiometer" ? "knob" : fp && /keypad/.test(fp.model) ? "key" : SOURCE_PINS[fp?.model ?? ""] ? "switch" : undefined;
        return control ? { kind: "item", item: id, at, control, ...(control === "key" ? { key: keyIndex(onItem, px, pz) } : {}) } : { kind: "item", item: id, at };
      }
      if (bestHole) {
        const [hx, hz] = g.holes.get(bestHole)!;
        return { kind: "hole", hole: bestHole, at: [hx, g.top, hz] };
      }
      let bestPin: string | null = null;
      let bp = 1.6 ** 2;
      for (const [id, s] of p.boardSpots) {
        if (!p.ctx.boardPins.some((b) => b.id === id && b.kind !== "other")) continue;
        const d = (s[0] - px) ** 2 + (s[2] - pz) ** 2;
        if (d < bp) {
          bp = d;
          bestPin = id;
        }
      }
      if (bestPin) return { kind: "board", pin: bestPin, at: p.boardSpots.get(bestPin)! };
      return { kind: "table", at };
    },
  }));

  const lit = new Set(p.overlay.holes);
  const litItems = new Set([...p.overlay.items, ...(p.overlay.selected ? [p.overlay.selected] : [])]);
  const litWires = new Set([...p.overlay.wires, ...(p.overlay.selected ? [p.overlay.selected] : [])]);
  const bx = p.boardAt[0] - p.boardSize[0] / 2;
  const bz = p.boardAt[2] - p.boardSize[1] / 2;
  const holeXs = holes.map(([, h]) => h[0]);
  const holeZs = holes.map(([, h]) => h[1]);

  return (
    <svg ref={svg} className={styles.svg} viewBox={`${box.x0} ${box.z0} ${box.w} ${box.h}`} role="img" aria-label={p.title}>
      <rect x={box.x0} y={box.z0} width={box.w} height={box.h} fill="#d9cbb4" />
      <rect x={bx} y={bz} width={p.boardSize[0]} height={p.boardSize[1]} rx={2} fill="#1b6f8f" />
      {[...p.boardSpots].map(([id, s]) => (
        <rect key={id} data-pin={id} x={s[0] - 1} y={s[2] - 1} width={2} height={2} fill="#111" stroke={lit.has(`board:${id}`) ? "#22c55e" : "none"} strokeWidth={0.5} />
      ))}
      <rect x={Math.min(...holeXs) - 4} y={Math.min(...holeZs) - 4} width={Math.max(...holeXs) - Math.min(...holeXs) + 8} height={Math.max(...holeZs) - Math.min(...holeZs) + 8} rx={1.5} fill="#f6f6f2" stroke="#c9c9c0" strokeWidth={0.3} />
      {g.rails.map((r) => (
        <line key={r.id} x1={Math.min(...holeXs)} x2={Math.max(...holeXs)} y1={r.z + (r.sign === "+" ? -1.6 : 1.6) * (r.side === "top" ? 1 : -1)} y2={r.z + (r.sign === "+" ? -1.6 : 1.6) * (r.side === "top" ? 1 : -1)} stroke={r.sign === "+" ? "#d7263d" : "#1e40af"} strokeWidth={0.35} />
      ))}
      {holes.map(([name, [x, z]]) => (
        <rect key={name} data-hole={name} x={x - 0.6} y={z - 0.6} width={1.2} height={1.2} fill={lit.has(name) ? "#22c55e" : "#55554f"} />
      ))}
      {p.overlay.ghost?.items.map((item) => {
        const fp = p.ctx.footprint(item);
        if (!fp) return null;
        const legs = legSpots(item, fp, g);
        const xs = legs.map((l) => l.at[0]);
        const zs = legs.map((l) => l.at[2]);
        return <rect key={`ghost-${item.id}`} x={Math.min(...xs) - 2} y={Math.min(...zs) - 2} width={Math.max(...xs) - Math.min(...xs) + 4} height={Math.max(...zs) - Math.min(...zs) + 4} fill="#2f80ed" fillOpacity={0.25} stroke="#2f80ed" strokeDasharray="1 1" strokeWidth={0.4} />;
      })}
      {items.map(({ item, legs, x0, x1, z0, z1 }) => {
        const led = p.live.leds.get(item.id);
        const fill = led && led.level > 0.02 ? led.color : p.live.pressed.has(item.id) ? "#94a3b8" : "#e2e8f0";
        return (
          <g key={item.id}>
            {led && led.level > 0.02 ? <circle cx={(x0 + x1) / 2} cy={(z0 + z1) / 2} r={6} fill={led.color} opacity={0.35 * led.level} /> : null}
            <rect x={x0} y={z0} width={x1 - x0} height={z1 - z0} rx={1} fill={fill} stroke={litItems.has(item.id) ? "#2f80ed" : "#475569"} strokeWidth={litItems.has(item.id) ? 0.7 : 0.35} />
            {legs.map((l) => (
              <circle key={l.name} cx={l.at[0]} cy={l.at[2]} r={0.7} fill={l.hole || "table" in item.at ? "#b45309" : "#ef4444"} />
            ))}
            {item.ohms !== undefined ? <Bands legs={legs} ohms={item.ohms} /> : null}
            <Polarity model={p.ctx.footprint(item)?.model ?? ""} legs={legs} />
            <text x={(x0 + x1) / 2} y={z0 - 1} fontSize={2.6} textAnchor="middle" fill="#1e293b">
              {p.label(item.id)}
              {p.live.servos.has(item.id) ? ` ${Math.round(p.live.servos.get(item.id)!)}°` : ""}
              {p.live.buzzing.has(item.id) ? " ♪" : ""}
              {shaftText(p.live.motors.get(item.id))}
              {SOURCE_PINS[p.ctx.footprint(item)?.model ?? ""] ? ` · ${t(p.live.off.has(item.id) ? "switchOff" : "switchOn")}` : ""}
              {p.live.relays.get(item.id) ? ` · ${t("relayClosed")}` : ""}
              {p.live.cm.has(item.id) ? ` · ${Math.round(p.live.cm.get(item.id)!)} cm` : ""}
            </text>
            {p.live.strips.get(item.id)?.map((c, i, all) => (
              <circle key={i} cx={x0 + ((i + 0.5) / all.length) * (x1 - x0)} cy={(z0 + z1) / 2} r={1.6} fill={`rgb(${c.r} ${c.g} ${c.b})`} stroke="#475569" strokeWidth={0.2} />
            ))}
            {Object.entries(p.live.marks.get(item.id) ?? {}).map(([name, level], i) => (
              <circle key={name} cx={x0 + 6 + i * 4} cy={z0 + 4} r={1.4} fill={level ? "#ff3020" : "#5c1814"} />
            ))}
            {p.live.motors.has(item.id) ? <Turning x={x1 - 6} z={(z0 + z1) / 2} rpm={Math.round(p.live.motors.get(item.id)!.rpm)} /> : null}
            {p.live.lcd.get(item.id)?.map((line, i) => (
              <text key={i} x={(x0 + x1) / 2} y={(z0 + z1) / 2 + (i - 0.5) * 4} fontSize={3} textAnchor="middle" fontFamily="monospace" fill="#16260a">
                {line}
              </text>
            ))}
          </g>
        );
      })}
      {wires.map(({ w, a, b, mx, mz }) => (
        <path key={w.id} d={`M${a[0]} ${a[2]} Q${mx} ${mz} ${b[0]} ${b[2]}`} fill="none" stroke={hex(WIRE_HEX[w.color])} strokeWidth={litWires.has(w.id) ? 1.4 : 0.9} strokeLinecap="round">
          <title>{p.wireLabel(w.color)}</title>
        </path>
      ))}
      {p.overlay.preview ? (
        <g>
          {p.overlay.preview.legs.map((l, i) => (
            <circle key={i} cx={l.at[0]} cy={l.at[2]} r={1.1} fill="none" stroke={l.hole && p.overlay.preview!.ok ? "#22c55e" : "#ef4444"} strokeWidth={0.5} />
          ))}
        </g>
      ) : null}
      {p.overlay.pending ? <circle cx={p.overlay.pending[0]} cy={p.overlay.pending[2]} r={1.4} fill="#2f80ed" /> : null}
    </svg>
  );
});

const shaftText = (m: ShaftLive | undefined): string => {
  const rpm = Math.round(m?.rpm ?? 0);
  return rpm === 0 ? "" : ` ${rpm > 0 ? "↻" : "↺"} ${Math.abs(rpm)} rpm`;
};

/** The shaft from above: a mark that goes round at its speed (T2.4), still with reduced motion. */
function Turning({ x, z, rpm }: { x: number; z: number; rpm: number }) {
  return (
    <g transform={`translate(${x} ${z})`}>
      <circle r={5} fill="#1d1d1f" />
      <line x2={4.4} y2={0} stroke="#ef4444" strokeWidth={1.2} strokeLinecap="round" className={rpm ? styles.turning : undefined} style={rpm ? { animationDuration: `${60 / Math.abs(rpm)}s`, animationDirection: rpm < 0 ? "reverse" : "normal" } : undefined} />
    </g>
  );
}

function keyIndex(it: { x0: number; x1: number; z0: number; z1: number }, px: number, pz: number): number {
  // the keypad from above: 4 × 4 keys in its upper part
  const col = Math.max(0, Math.min(3, Math.floor(((px - it.x0) / (it.x1 - it.x0)) * 4)));
  const row = Math.max(0, Math.min(3, Math.floor(((pz - it.z0) / ((it.z1 - it.z0) * 0.45)) * 4)));
  return row * 4 + col;
}

/** Etapa 28.1.2: a resistor's four bands from its value, across its body between the legs. */
function Bands({ legs, ohms }: { legs: readonly { at: V3 }[]; ohms: number }) {
  const bands = bandsOf(ohms);
  if (!bands || legs.length < 2) return null;
  const [a, b] = [legs[0]!.at, legs[legs.length - 1]!.at];
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dz) || 1;
  const [nx, nz] = [-dz / len, dx / len];
  return (
    <g>
      {bands.map((c, i) => {
        const f = [0.3, 0.4, 0.5, 0.68][i]!;
        const cx = a[0] + dx * f;
        const cz = a[2] + dz * f;
        return <line key={i} x1={cx - nx * 1.1} y1={cz - nz * 1.1} x2={cx + nx * 1.1} y2={cz + nz * 1.1} stroke={BAND_HEX[c]} strokeWidth={0.6} />;
      })}
    </g>
  );
}

/** The + and − of a polar part, beside its legs. */
function Polarity({ model, legs }: { model: string; legs: readonly { name: string; at: V3 }[] }) {
  const pol = model.startsWith("led") ? (["ANODE", "K"] as const) : model === "buzzer-active" ? (["IN", "GND"] as const) : null;
  if (!pol) return null;
  return (
    <g fontSize={2.4} fontWeight={700} textAnchor="middle">
      {pol.map((name, i) => {
        const l = legs.find((x) => x.name === name);
        return l ? (
          <text key={name} x={l.at[0]} y={l.at[2] + 3.2} fill={i === 0 ? "#b91c1c" : "#1e293b"}>
            {i === 0 ? "+" : "−"}
          </text>
        ) : null;
      })}
    </g>
  );
}
