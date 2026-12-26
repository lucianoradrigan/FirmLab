import * as z from "zod/mini";
import { type IotState, IotStateSchema, newLink, telemetryTopic, VIRTUAL_BROKER } from "./iot";
import { BenchSchema } from "./bench/model";

// Integration projects: one or more microcontrollers with one or more microprocessors (a Linux
// board), the links between them, and the increments the student builds one after another. Each
// "saved increment" is a snapshot of the whole project, so the student can look back or go back.
// Pure: no React, no storage. The store (features/integration/project-store.ts) keeps them in this
// browser under "firmlab-projects", so the progress file carries them.

export const BUSES = ["uart", "usb-serial", "i2c", "spi", "can", "wifi-mqtt", "ble", "espnow", "ethernet"] as const;
export type Bus = (typeof BUSES)[number];

export const STATUSES = ["todo", "doing", "done"] as const;
export type Status = (typeof STATUSES)[number];

/**
 * A board's or a part's name, which every view looks up in its tables. "toString" and the like are in
 * every JavaScript object: a hand-edited file that used one opened a page that broke (C2.6).
 */
const PackId = z.string().check(z.refine((id) => !(id in Object.prototype)));
/** A wire of a link: a pin on the `from` board to a pin on the `to` board (Etapa 13.6). */
const Wire = z.object({ from: z.string(), to: z.string() });
const Link = z.object({
  from: PackId,
  to: PackId,
  bus: z.enum(BUSES),
  wires: z.optional(z.array(Wire)),
  /** Línea T, T3.5: false: the student left the common GND out. Absent, FirmLab joins them. */
  ground: z.optional(z.boolean()),
});
/**
 * A part of the catalogue (packs/components/<module>/module.json) on one of the project's boards:
 * which board pin each of its signals goes to, and the I²C address it answers on.
 */
/**
 * Etapa 23.4: how a part is fed and adapted, which the wiring checks need: a divider on an output
 * above the board's logic (an HC-SR04's 5 V echo), where a load takes its current from (its own
 * supply, the board's 5 V, or, wrongly, a pin), a strip's LED count and a level shifter on its data.
 */
export const POWER_SOURCES = ["separate", "board", "pin"] as const;
export type PowerSource = (typeof POWER_SOURCES)[number];
const PartOptions = z.object({
  divider: z.optional(z.boolean()),
  power: z.optional(z.enum(POWER_SOURCES)),
  leds: z.optional(z.number().check(z.int(), z.minimum(1), z.maximum(300))),
  levelShifter: z.optional(z.boolean()),
  /** Etapa 26.2: an LED's series resistor (ohms), worked out from the board's logic when absent. */
  resistor: z.optional(z.number().check(z.minimum(1), z.maximum(1_000_000))),
  /** Etapa 26.2: a button's pull-up: the pin's own (the default) or a 10 kΩ resistor to the supply. */
  pullup: z.optional(z.enum(["internal", "external"])),
  /** Etapa 28B: an LED's colour on the bench (its model); absent: red. */
  color: z.optional(z.enum(["red", "green", "yellow", "blue", "white"])),
  /** Línea T, T2b.5: which leg an RGB LED's colours share; absent: the cathode. */
  common: z.optional(z.enum(["cathode", "anode"])),
  /** T2b.4: a 28BYJ-48's gearbox: as it really is (1:63.68, the default) or 1:64. */
  gear: z.optional(z.enum(["real", "ideal"])),
  /** Línea P, P1: used as a bare chip (its module.json has `forms.chip`); absent: its module. */
  form: z.optional(z.enum(["breakout", "chip"])),
  /** What the student took out from around the chip: the ids of its `needs`. */
  omit: z.optional(z.array(z.string())),
});
const Part = z.object({
  id: z.string(),
  module: PackId,
  board: PackId,
  pins: z.record(z.string(), z.string()),
  address: z.optional(z.number()),
  options: z.optional(PartOptions),
});
/** The program of one board, as the student writes it in the project. */
const Code = z.record(z.string(), z.string());
const Increment = z.object({
  id: z.string(),
  title: z.string(),
  notes: z.string(),
  status: z.enum(STATUSES),
  /** The step of a guided lab this increment follows, if any. */
  step: z.optional(z.number()),
});
// Projects saved before Etapa 13.6 have no parts and no code: both are optional, so they still parse.
const State = z.object({
  boards: z.array(PackId),
  links: z.array(Link),
  increments: z.array(Increment),
  parts: z.optional(z.array(Part)),
  code: z.optional(Code),
  /** The network (Etapa 16.6): nodes, one per physical board, and links with their parameters. */
  iot: z.optional(IotStateSchema),
  /**
   * Etapa 26.2: the I²C pull-ups of each board's bus. Absent (every project before Etapa 26, and
   * the default) means FirmLab draws them when the board has none; false means the student took
   * them out (a module that brings its own), and the checks say so.
   */
  pullups: z.optional(z.record(z.string(), z.boolean())),
  /**
   * Etapa 26.1/26.4: where the student moved things in each view, by the id of the block (a part,
   * a board, or a board's I²C pull-ups), in the view's units. Only positions: the connections are
   * the parts' pins and the links' wires, the netlist every view draws.
   */
  layout: z.optional(z.record(z.string(), z.record(z.string(), z.tuple([z.number(), z.number()])))),
  /**
   * Etapa 28B.1: the bench (breadboard, parts in their holes, wires), when the project has one.
   * The parts' pins stay the connections every view reads; domain/bench keeps the two in step.
   */
  bench: z.optional(BenchSchema),
});
const Snapshot = z.object({ id: z.string(), at: z.string(), label: z.string(), state: State });
/**
 * The stored shape's version: 1 (no field) before Etapa 16.6, 2 since, 3 since Etapa 26 (the I²C
 * pull-ups, the views' positions and two part options, all optional: a schema-2 project reads as
 * it is), 4 since Etapa 28B (the bench, optional: a schema-3 project reads as it is and opens with
 * an automatic bench). migrateProject brings any older one to the current version.
 */
export const PROJECT_SCHEMA = 4;
const Project = z.object({
  schema: z.optional(z.number()),
  id: z.string(),
  name: z.string(),
  /** The guided lab it was started from (features/integration/guides.ts), if any. */
  guide: z.optional(z.string()),
  created: z.string(),
  updated: z.string(),
  ...State.shape,
  snapshots: z.array(Snapshot),
});

export type Link = z.infer<typeof Link>;
export type Wire = z.infer<typeof Wire>;
export type Part = z.infer<typeof Part>;
export type PartOptions = z.infer<typeof PartOptions>;
export type Increment = z.infer<typeof Increment>;
export type ProjectState = z.infer<typeof State>;
export type Snapshot = z.infer<typeof Snapshot>;
export type Project = z.infer<typeof Project>;

/** One stored project, or null when it is not one. Older shapes are migrated first. */
export function parseProject(raw: unknown): Project | null {
  const r = Project.safeParse(raw);
  return r.success ? migrateProject(r.data) : null;
}

/** What a stored list turns into: the projects that parse; anything else is dropped, never thrown. */
export function parseProjects(raw: unknown): Project[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p) => {
    const r = Project.safeParse(p);
    return r.success ? [migrateProject(r.data)] : [];
  });
}

/** The boards that are gateways when a project is migrated: the Linux boards of the course. */
const looksLikeGateway = (board: string) => board.startsWith("raspberry-pi");

/**
 * Schema 1 → 2 (Etapa 16.6). A schema-1 project's Wi-Fi/MQTT links become an IoT network: one node
 * per board (a Raspberry Pi a gateway, any other a sensor), the browser's virtual broker, and an
 * MQTT link from each sensor to each gateway it was linked to, on its telemetry topic. Nothing of
 * the old fields is removed, so the student's wires, parts, code and history stay. Idempotent.
 */
export function migrateProject(p: Project): Project {
  if ((p.schema ?? 1) >= PROJECT_SCHEMA) return p;
  // 2 → 3 and 3 → 4: nothing to move (the new fields are optional, their absence is the old behaviour).
  if ((p.schema ?? 1) === 2 || p.schema === 3) return { ...p, schema: PROJECT_SCHEMA };
  const mqtt = p.links.filter((l) => l.bus === "wifi-mqtt" && l.from !== l.to);
  if (p.iot || mqtt.length === 0) return { ...p, schema: PROJECT_SCHEMA };
  const boards = [...new Set(mqtt.flatMap((l) => [l.from, l.to]))].filter((b) => p.boards.includes(b));
  let sensors = 0;
  const nodes = boards.map((board) => {
    const gateway = looksLikeGateway(board);
    return { id: `n-${board}`, board, role: gateway ? ("gateway" as const) : ("sensor" as const), name: gateway ? "gateway" : `nodo-${++sensors}`, blocks: [] };
  });
  const broker = { id: "n-broker", board: VIRTUAL_BROKER, role: "broker" as const, name: "broker", blocks: [] };
  const byBoard = new Map(nodes.map((n) => [n.board, n]));
  const links = mqtt.flatMap((l, i) => {
    const a = byBoard.get(l.from);
    const b = byBoard.get(l.to);
    if (!a || !b) return [];
    const [from, to] = a.role === "gateway" && b.role === "sensor" ? [b, a] : [a, b];
    return [{ ...newLink(`l-${i + 1}`, from, to, "mqtt", broker), topic: telemetryTopic(from.name) }];
  });
  const iot: IotState = { nodes: [...nodes, broker], links };
  return { ...p, schema: PROJECT_SCHEMA, iot };
}

/** A short id that does not repeat in practice (time + randomness), safe in a URL. */
export function newId(now: Date = new Date()): string {
  return `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function newProject(
  name: string,
  state: ProjectState,
  now: Date = new Date(),
  guide?: string,
): Project {
  const at = now.toISOString();
  return {
    schema: PROJECT_SCHEMA,
    id: newId(now),
    name,
    ...(guide ? { guide } : {}),
    created: at,
    updated: at,
    ...stateOf(state),
    snapshots: [],
  };
}

/** The project's working state, copied (a snapshot must not change with the project). */
export const stateOf = (p: ProjectState): ProjectState => ({
  boards: [...p.boards],
  links: p.links.map((l) => ({ ...l, ...(l.wires ? { wires: l.wires.map((w) => ({ ...w })) } : {}) })),
  increments: p.increments.map((i) => ({ ...i })),
  ...(p.parts ? { parts: p.parts.map((x) => ({ ...x, pins: { ...x.pins } })) } : {}),
  ...(p.code ? { code: { ...p.code } } : {}),
  ...(p.iot
    ? { iot: { ...p.iot, nodes: p.iot.nodes.map((n) => ({ ...n, blocks: [...n.blocks] })), links: p.iot.links.map((l) => ({ ...l })) } }
    : {}),
  ...(p.pullups ? { pullups: { ...p.pullups } } : {}),
  ...(p.bench ? { bench: structuredClone(p.bench) } : {}),
  ...(p.layout ? { layout: Object.fromEntries(Object.entries(p.layout).map(([view, at]) => [view, { ...at }])) } : {}),
});

/** Save the current state as a named increment, newest first. */
export function saveSnapshot(p: Project, label: string, now: Date = new Date()): Project {
  const snap: Snapshot = { id: newId(now), at: now.toISOString(), label, state: stateOf(p) };
  return { ...p, updated: snap.at, snapshots: [snap, ...p.snapshots] };
}

/** Go back to a saved increment: its state becomes the working one; the history stays. */
export function restoreSnapshot(p: Project, snapshotId: string, now: Date = new Date()): Project {
  const snap = p.snapshots.find((s) => s.id === snapshotId);
  if (!snap) return p;
  // A snapshot from before parts and code existed brings the project back to none of either.
  return { ...p, parts: undefined, code: undefined, iot: undefined, pullups: undefined, layout: undefined, ...stateOf(snap.state), updated: now.toISOString() };
}

export function progressOf(p: ProjectState): { done: number; total: number } {
  return { done: p.increments.filter((i) => i.status === "done").length, total: p.increments.length };
}

/** The increment to work on: the first one not done, or null when all are. */
export const currentIncrement = (p: ProjectState): Increment | null =>
  p.increments.find((i) => i.status !== "done") ?? null;

export type ProjectWarning =
  | { readonly kind: "noMcu" }
  | { readonly kind: "noMpu" }
  | { readonly kind: "unlinked"; readonly board: string }
  | { readonly kind: "strayLink"; readonly index: number }
  | { readonly kind: "selfLink"; readonly index: number };

/**
 * What keeps a project from being an integration: it needs at least one microcontroller and one
 * microprocessor, every board linked to another, and links only between its own boards.
 */
export function checkProject(p: ProjectState, isMpu: (boardId: string) => boolean): ProjectWarning[] {
  const out: ProjectWarning[] = [];
  // Etapa 26.2: a project of one board is a project too: the MCU + MPU pair is only asked of
  // projects that already join boards.
  if (p.boards.length > 1 && !p.boards.some((b) => !isMpu(b))) out.push({ kind: "noMcu" });
  if (p.boards.length > 1 && !p.boards.some((b) => isMpu(b))) out.push({ kind: "noMpu" });
  p.links.forEach((l, index) => {
    if (l.from === l.to) out.push({ kind: "selfLink", index });
    else if (!p.boards.includes(l.from) || !p.boards.includes(l.to)) out.push({ kind: "strayLink", index });
  });
  if (p.boards.length > 1) {
    for (const board of p.boards) {
      if (!p.links.some((l) => l.from !== l.to && (l.from === board || l.to === board))) {
        out.push({ kind: "unlinked", board });
      }
    }
  }
  return out;
}
