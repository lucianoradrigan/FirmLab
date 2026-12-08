import * as z from "zod/mini";

// Integration projects: one or more microcontrollers with one or more microprocessors (a Linux
// board), the links between them, and the increments the student builds one after another. Each
// "saved increment" is a snapshot of the whole project, so the student can look back or go back.
// Pure: no React, no storage. The store (features/integration/project-store.ts) keeps them in this
// browser under "embedded-ia-projects", so the progress file carries them.

export const BUSES = ["uart", "usb-serial", "i2c", "spi", "can", "wifi-mqtt", "ble", "ethernet"] as const;
export type Bus = (typeof BUSES)[number];

export const STATUSES = ["todo", "doing", "done"] as const;
export type Status = (typeof STATUSES)[number];

const Link = z.object({ from: z.string(), to: z.string(), bus: z.enum(BUSES) });
const Increment = z.object({
  id: z.string(),
  title: z.string(),
  notes: z.string(),
  status: z.enum(STATUSES),
  /** The step of a guided lab this increment follows, if any. */
  step: z.optional(z.number()),
});
const State = z.object({
  boards: z.array(z.string()),
  links: z.array(Link),
  increments: z.array(Increment),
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
export type Increment = z.infer<typeof Increment>;
export type ProjectState = z.infer<typeof State>;
export type Snapshot = z.infer<typeof Snapshot>;
export type Project = z.infer<typeof Project>;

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
    boards: [...state.boards],
    links: state.links.map((l) => ({ ...l })),
    increments: state.increments.map((i) => ({ ...i })),
    snapshots: [],
  };
}

/** The project's working state, copied (a snapshot must not change with the project). */
export const stateOf = (p: ProjectState): ProjectState => ({
  boards: [...p.boards],
  links: p.links.map((l) => ({ ...l })),
  increments: p.increments.map((i) => ({ ...i })),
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
  return { ...p, ...stateOf(snap.state), updated: now.toISOString() };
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
