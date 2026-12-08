import * as z from "zod/mini";

// Integration projects: one or more microcontrollers with one or more microprocessors (a Linux
// board), the links between them, and the increments the student builds one after another. Each
// "saved increment" is a snapshot of the whole project, so the student can look back or go back.
// Pure: no React, no storage. The store (features/integration/project-store.ts) keeps them in this
// browser under "firmlab-projects", so the progress file carries them.

export const BUSES = ["uart", "usb-serial", "i2c", "spi", "can", "wifi-mqtt", "ble", "ethernet"] as const;
export type Bus = (typeof BUSES)[number];

export const STATUSES = ["todo", "doing", "done"] as const;
export type Status = (typeof STATUSES)[number];

/** A wire of a link: a pin on the `from` board to a pin on the `to` board (Etapa 13.6). */
const Wire = z.object({ from: z.string(), to: z.string() });
const Link = z.object({ from: z.string(), to: z.string(), bus: z.enum(BUSES), wires: z.optional(z.array(Wire)) });
/**
 * A part of the catalogue (packs/components/<module>/module.json) on one of the project's boards:
 * which board pin each of its signals goes to, and the I²C address it answers on.
 */
const Part = z.object({
  id: z.string(),
  module: z.string(),
  board: z.string(),
  pins: z.record(z.string(), z.string()),
  address: z.optional(z.number()),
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
  boards: z.array(z.string()),
  links: z.array(Link),
  increments: z.array(Increment),
  parts: z.optional(z.array(Part)),
  code: z.optional(Code),
});
const Snapshot = z.object({ id: z.string(), at: z.string(), label: z.string(), state: State });
const Project = z.object({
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
export type Increment = z.infer<typeof Increment>;
export type ProjectState = z.infer<typeof State>;
export type Snapshot = z.infer<typeof Snapshot>;
export type Project = z.infer<typeof Project>;

/** One stored project, or null when it is not one. */
export function parseProject(raw: unknown): Project | null {
  const r = Project.safeParse(raw);
  return r.success ? r.data : null;
}

/** What a stored list turns into: the projects that parse; anything else is dropped, never thrown. */
export function parseProjects(raw: unknown): Project[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p) => {
    const r = Project.safeParse(p);
    return r.success ? [r.data] : [];
  });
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
  return { ...p, parts: undefined, code: undefined, ...stateOf(snap.state), updated: now.toISOString() };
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
  if (!p.boards.some((b) => !isMpu(b))) out.push({ kind: "noMcu" });
  if (!p.boards.some((b) => isMpu(b))) out.push({ kind: "noMpu" });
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
