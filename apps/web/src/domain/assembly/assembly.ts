import type { BoardKit, KitPin } from "@firmlab/pack-schema/kit";
import type { MotorState } from "@firmlab/sim-core/parts";
import type { Board } from "../board";
import type { ProjectState } from "../integration";
import type { PartLive } from "../parts/live";
import { mcuPinOf } from "../project-wiring";
import type { NetBus } from "../schematic/netlist";

// Etapa 20.6: where things go in the 3D assembly, in millimetres, in the scene's frame: x to the
// right, y up, z towards the viewer; each board's frame is the board frame of the kits (origin at
// the PCB's centre, top face at y = 0). Pure, so the wires can be tested without WebGL.
//
// A pin's place comes, in this order, from: the kit's headers (`position` in mm from the PCB's
// top-left corner, pins.csv's place along the header), the Raspberry Pi's mechanical drawing
// (mechanical.json), or an estimate along the board's long edges for a drawn board (its pack has
// no positions). A pin on no header leaves from the nearest connector, and the view says so.

export type Vec3 = readonly [number, number, number];

export interface PinSpot {
  readonly x: number;
  readonly z: number;
  /** Where the place came from: exact in the first two, approximate in the others. */
  readonly source: "kit" | "mechanical" | "estimated" | "nearest";
  readonly header?: string;
}

/** The Raspberry Pi's 40-pin header, from mechanical.json (mm from the top-left corner). */
export interface PiHeader {
  readonly pitch: number;
  readonly pin1: readonly [number, number];
  readonly evenRow: readonly [number, number];
}

export interface BoardFacts {
  readonly board: Board;
  readonly kit?: { readonly kit: BoardKit; readonly pins: readonly KitPin[] };
  readonly piHeader?: PiHeader;
}

/** How high a header's pins stand over the PCB, where a wire starts (mm). */
export const HEADER_TOP = 8.5;
const EDGE = 1.27;

const size = (f: BoardFacts) => {
  const d = f.kit?.kit.dimensions ?? f.board.dimensions;
  return { w: d?.width ?? 60, h: d?.height ?? 30 };
};

/** A pin's place on its board (board frame, mm), or null when the board has no such pin at all. */
export function pinSpot(f: BoardFacts, pin: string): PinSpot | null {
  const { w, h } = size(f);
  const names = new Set([pin, mcuPinOf(pin)]);
  if (f.kit) {
    const kp = f.kit.pins.find((p) => (p.mcuPin && names.has(p.mcuPin)) || names.has(p.label));
    const header = kp ? f.kit.kit.headers.find((x) => x.id === kp.header) : undefined;
    if (kp && header?.position) {
      const pitch = header.pitch_mm;
      const along = (kp.col ?? kp.position) - 1;
      const across = (kp.row ?? 1) - 1;
      const run = header.side === "top" || header.side === "bottom";
      const x = header.position.x + (run ? along * pitch : across * pitch);
      const y = header.position.y + (run ? across * pitch : along * pitch);
      return { x: x - w / 2, z: y - h / 2, source: "kit", header: header.id };
    }
    // On the board but on no header with a position: from the nearest connector.
    const first = f.kit.kit.headers.find((x) => x.position);
    if (kp && first?.position) return { x: first.position.x - w / 2, z: first.position.y - h / 2, source: "nearest", header: first.id };
  }
  const headers = f.board.headers ?? [];
  if (f.piHeader) {
    for (const hd of headers) {
      const i = hd.pins.findIndex((p) => names.has(p));
      if (i < 0) continue;
      const odd = hd.id.includes("odd");
      const [x0, y0] = odd ? f.piHeader.pin1 : f.piHeader.evenRow;
      return { x: x0 + i * f.piHeader.pitch - w / 2, z: y0 - h / 2, source: "mechanical", header: hd.id };
    }
  }
  // A drawn board: its headers along the two long edges, pin 1 at the left.
  for (const hd of headers) {
    const i = hd.pins.findIndex((p) => names.has(p));
    if (i < 0) continue;
    const n = hd.pins.length;
    const span = Math.min(w - 6, (n - 1) * 2.54);
    const x = -span / 2 + (n > 1 ? (i * span) / (n - 1) : 0);
    const z = hd.side === "L" ? -(h / 2 - EDGE - 1.27) : h / 2 - EDGE - 1.27;
    return { x, z, source: "estimated", header: hd.id };
  }
  return null;
}

export interface PlacedBoard {
  readonly id: string;
  /** Its centre in the scene (mm). */
  readonly at: Vec3;
  readonly w: number;
  readonly h: number;
}
export interface PlacedPart {
  readonly id: string;
  readonly module: string;
  readonly board: string;
  readonly at: Vec3;
  /** Each signal's pin on the module, in the scene. */
  readonly pins: Readonly<Record<string, Vec3>>;
}
export interface WirePlan {
  readonly key: string;
  readonly part: string;
  readonly signal: string;
  readonly board: string;
  readonly pin: string;
  readonly bus: NetBus;
  readonly net: string;
  readonly points: readonly Vec3[];
  readonly source: PinSpot["source"];
}
export interface Assembly {
  readonly boards: readonly PlacedBoard[];
  readonly parts: readonly PlacedPart[];
  readonly wires: readonly WirePlan[];
  /** Pins placed approximately, for the note under the view: `${board}|${pin}|${source}`. */
  readonly approximate: readonly string[];
  /** The whole scene's extent (mm), for the camera. */
  readonly extent: { readonly min: Vec3; readonly max: Vec3 };
}

export const MODULE = { w: 22, d: 16, pitch: 2.54, pinTop: 6 } as const;
const BOARD_GAP = 50;
const PART_GAP = 30;
const FRONT = 34;

/** The wire's path: up from the board pin, an arch, and down onto the module's pin. */
export function wirePoints(a: Vec3, b: Vec3, lane = 0): Vec3[] {
  const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const lift = 10 + Math.min(30, dist * 0.25) + lane * 2.5;
  return [
    a,
    [a[0], a[1] + 8, a[2]],
    [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + lift, (a[2] + b[2]) / 2],
    [b[0], b[1] + 8, b[2]],
    b,
  ];
}

export function layoutAssembly(
  p: ProjectState,
  facts: (board: string) => BoardFacts | undefined,
  netOf: (board: string, pin: string) => { net: string; bus: NetBus } | undefined,
  signalsOf: (module: string) => readonly string[],
): Assembly {
  const boards: PlacedBoard[] = [];
  let x = 0;
  for (const id of p.boards) {
    const f = facts(id);
    if (!f) continue;
    const { w, h } = size(f);
    boards.push({ id, at: [x + w / 2, 0, 0], w, h });
    x += w + BOARD_GAP;
  }
  const at = new Map(boards.map((b) => [b.id, b]));
  const parts: PlacedPart[] = [];
  const wires: WirePlan[] = [];
  const approximate: string[] = [];
  for (const b of boards) {
    const mine = (p.parts ?? []).filter((x) => x.board === b.id);
    mine.forEach((part, k) => {
      const cx = b.at[0] + (k - (mine.length - 1) / 2) * PART_GAP;
      const cz = b.h / 2 + FRONT;
      const signals = signalsOf(part.module);
      const pins: Record<string, Vec3> = {};
      signals.forEach((s, i) => {
        // The module's header along its back edge, facing the board.
        pins[s] = [cx + (i - (signals.length - 1) / 2) * MODULE.pitch, MODULE.pinTop, cz - MODULE.d / 2 + 1.5];
      });
      parts.push({ id: part.id, module: part.module, board: b.id, at: [cx, 0, cz], pins });
      signals.forEach((s, i) => {
        const pin = part.pins[s];
        const to = pins[s];
        const f = facts(b.id);
        if (!pin || !to || !f) return;
        const spot = pinSpot(f, pin);
        if (!spot) return;
        if (spot.source !== "kit" && spot.source !== "mechanical") approximate.push(`${b.id}|${pin}|${spot.source}`);
        const from: Vec3 = [b.at[0] + spot.x, HEADER_TOP, b.at[2] + spot.z];
        const net = netOf(b.id, pin);
        wires.push({
          key: `${part.id}:${s}`,
          part: part.id,
          signal: s,
          board: b.id,
          pin,
          bus: net?.bus ?? "gpio",
          net: net?.net ?? "",
          points: wirePoints(from, to, i),
          source: spot.source,
        });
      });
    });
  }
  // Wires between boards (a wired link): from one header to the other, a higher arch.
  for (const l of p.links) {
    const a = at.get(l.from);
    const b = at.get(l.to);
    const fa = facts(l.from);
    const fb = facts(l.to);
    if (!a || !b || !fa || !fb) continue;
    (l.wires ?? []).forEach((w, i) => {
      const sa = pinSpot(fa, w.from);
      const sb = pinSpot(fb, w.to);
      if (!sa || !sb) return;
      const net = netOf(l.from, w.from);
      wires.push({
        key: `link:${l.from}:${w.from}:${l.to}:${w.to}`,
        part: "",
        signal: w.from,
        board: l.from,
        pin: w.from,
        bus: net?.bus ?? "uart",
        net: net?.net ?? "",
        points: wirePoints([a.at[0] + sa.x, HEADER_TOP, sa.z], [b.at[0] + sb.x, HEADER_TOP, sb.z], i + 4),
        source: sa.source === "kit" && sb.source === "kit" ? "kit" : "estimated",
      });
    });
  }
  const all = [...boards.flatMap((b) => [[b.at[0] - b.w / 2, 0, -b.h / 2] as Vec3, [b.at[0] + b.w / 2, 0, b.h / 2] as Vec3]), ...parts.map((q) => q.at), ...wires.flatMap((w) => w.points)];
  const min: Vec3 = [Math.min(...all.map((v) => v[0]), 0), Math.min(...all.map((v) => v[1]), 0), Math.min(...all.map((v) => v[2]), 0)];
  const max: Vec3 = [Math.max(...all.map((v) => v[0]), 1), Math.max(...all.map((v) => v[1]), 1), Math.max(...all.map((v) => v[2]), 1)];
  return { boards, parts, wires, approximate: [...new Set(approximate)].sort(), extent: { min, max } };
}

/** A point along a polyline-ish path at fraction t (0..1), by segment length: the pulse's place. */
export function along(points: readonly Vec3[], t: number): Vec3 {
  const lengths = points.slice(1).map((q, i) => {
    const p0 = points[i] ?? q;
    return Math.hypot(q[0] - p0[0], q[1] - p0[1], q[2] - p0[2]);
  });
  const total = lengths.reduce((s, l) => s + l, 0);
  let d = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lengths.length; i++) {
    const l = lengths[i] ?? 0;
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) break;
    if (d <= l || i === lengths.length - 1) {
      const k = l > 0 ? Math.min(1, d / l) : 0;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
    d -= l;
  }
  return points[points.length - 1] ?? [0, 0, 0];
}

/** What the simulation shows in 3D: lit LEDs, switched relays, busy wires; and the same in text. */
export interface AssemblyLive {
  readonly on: ReadonlySet<string>;
  readonly busy: ReadonlySet<string>;
  /** One line per part with a state, for the text under the view (always there: the only signal with reduced motion). */
  readonly lines: readonly AssemblyLine[];
}
export interface AssemblyLine {
  readonly part: string;
  readonly state: "on" | "off" | "busy";
  readonly detail: string;
  /** A motor's model says more than on or off: its direction, its speed and what they come from. */
  readonly motor?: MotorState;
  /** T2.5: an LED's light, a servo's angle, a strip's lit LEDs: what tells 10 % from 100 %. */
  readonly amount?: { readonly kind: "duty" | "angle" | "lit"; readonly value: number };
}

function amountOf(live: PartLive | undefined): AssemblyLine["amount"] {
  if (live?.kind === "led" && live.duty !== null && live.duty > 0 && live.duty < 1) return { kind: "duty", value: Math.round(live.duty * 100) };
  if (live?.kind === "servo" && live.state.angle !== null) return { kind: "angle", value: Math.round(live.state.angle) };
  if (live?.kind === "strip") return { kind: "lit", value: live.leds.filter((c) => c.r || c.g || c.b).length };
  return undefined;
}

/** Whether a part is doing its job, from its model (domain/parts/live.ts); null when it has no such state. */
function isOn(live: PartLive | undefined): boolean | null {
  switch (live?.kind) {
    case "led":
      return live.duty === null ? null : live.duty > 0;
    case "motor":
      return live.state.speed > 0 && live.powered !== false;
    case "continuous":
      return live.state.motor.speed > 0;
    case "stepper":
      return live.half === null ? null : live.rate !== 0;
    case "rgb":
      return live.driven ? live.color.r + live.color.g + live.color.b > 0 : null;
    case "relay":
      return live.closed;
    case "servo":
      return live.state.angle !== null;
    case "buzzer":
      return live.state.sounding;
    case "strip":
      return live.frames === 0 ? null : live.leds.some((c) => c.r || c.g || c.b);
    default:
      return null;
  }
}

/**
 * Each part's state comes from its behaviour model (`parts`, partsLive), never from «some wire is
 * high» (Línea T, T0.5: a motor with only STBY high is still). `live` is the nets', for the busy buses.
 */
export function assemblyLive(a: Assembly, live: ReadonlyMap<string, { activity?: { text: string } }>, parts: ReadonlyMap<string, PartLive>): AssemblyLive {
  const on = new Set<string>();
  const busy = new Set<string>();
  const lines: AssemblyLine[] = [];
  for (const part of a.parts) {
    let activity: string | undefined;
    for (const w of a.wires) {
      const text = w.part === part.id ? live.get(w.net)?.activity?.text : undefined;
      if (text === undefined) continue;
      busy.add(w.key);
      activity ??= text;
    }
    const model = parts.get(part.id);
    const lit = isOn(model);
    if (lit !== null) {
      if (lit) on.add(part.id);
      const amount = amountOf(model);
      lines.push({ part: part.id, state: lit ? "on" : "off", detail: "", ...(amount ? { amount } : {}), ...(model?.kind === "motor" ? { motor: model.state } : {}) });
    } else if (activity !== undefined) lines.push({ part: part.id, state: "busy", detail: activity });
  }
  return { on, busy, lines };
}
