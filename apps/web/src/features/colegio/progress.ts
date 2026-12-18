import { useMemo } from "react";
import { COLEGIO_PROJECTS, type ColegioProject } from "@/content/colegio/projects";
import { createPersistentStore, useStore } from "@/lib/storage";

// Etapa 24.2: each Colegio project's guided steps already done, in this browser only. The key starts
// with "firmlab", so the progress file (Settings) carries it to another computer. No names, no
// accounts: only which steps of which project.
const store = createPersistentStore<unknown>("firmlab-colegio-avance", {});

export type ColegioProgress = Readonly<Record<string, readonly number[]>>;

/** What was stored, kept only where it makes sense (a hand-edited progress file cannot break it). */
export function parseProgress(raw: unknown): ColegioProgress {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number[]> = {};
  for (const project of COLEGIO_PROJECTS) {
    const steps = (raw as Record<string, unknown>)[project.id];
    if (!Array.isArray(steps)) continue;
    const valid = [...new Set(steps.filter((s): s is number => Number.isInteger(s) && s >= 0 && s < project.checks.length))].sort((a, b) => a - b);
    if (valid.length) out[project.id] = valid;
  }
  return out;
}

export function useColegioProgress(): ColegioProgress {
  const raw = useStore(store);
  return useMemo(() => parseProgress(raw), [raw]);
}

export const colegioProgress = {
  markStep(project: string, step: number): void {
    store.set((raw: unknown) => {
      const now = parseProgress(raw);
      const done = now[project] ?? [];
      return done.includes(step) ? now : { ...now, [project]: [...done, step].sort((a, b) => a - b) };
    });
  },
  reset(project: string): void {
    store.set((raw: unknown) => {
      const { [project]: _, ...rest } = parseProgress(raw);
      return rest;
    });
  },
};

export const stepsDone = (progress: ColegioProgress, project: ColegioProject): number => progress[project.id]?.length ?? 0;
export const isFinished = (progress: ColegioProgress, project: ColegioProject): boolean => stepsDone(progress, project) === project.checks.length;
