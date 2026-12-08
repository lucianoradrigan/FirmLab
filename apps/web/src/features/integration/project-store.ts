import { useMemo } from "react";
import { type Project, parseProjects } from "@/domain/integration";
import { createPersistentStore, useStore } from "@/lib/storage";

// The integration projects, in this browser. The key starts with "embedded-ia", so the progress
// file (Settings) carries them; what is read back is parsed, so a hand-edited file cannot break it.
const store = createPersistentStore<unknown>("embedded-ia-projects", []);

export function useProjects(): Project[] {
  const raw = useStore(store);
  return useMemo(() => parseProjects(raw), [raw]);
}

export const projectStore = {
  /** Add or replace a project (by id); the newest change first. */
  put(project: Project): void {
    store.set((raw: unknown) => [project, ...parseProjects(raw).filter((p) => p.id !== project.id)]);
  },
  remove(id: string): void {
    store.set((raw: unknown) => parseProjects(raw).filter((p) => p.id !== id));
  },
};
