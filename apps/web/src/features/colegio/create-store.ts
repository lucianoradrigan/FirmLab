import { useMemo } from "react";
import { type Project, parseProjects } from "@/domain/integration";
import { createPersistentStore, useStore } from "@/lib/storage";

// Etapa 24.2: «Crea el tuyo», the student's own Colegio projects. The same shape as the Projects of
// Universidad (so the engine draws them), kept apart: they never show in the other section. The key
// starts with "firmlab", so the progress file carries them.
const store = createPersistentStore<unknown>("firmlab-colegio-crea", []);

export function useOwnProjects(): Project[] {
  const raw = useStore(store);
  return useMemo(() => parseProjects(raw), [raw]);
}

export const ownProjects = {
  put(project: Project): void {
    store.set((raw: unknown) => [project, ...parseProjects(raw).filter((p) => p.id !== project.id)]);
  },
  remove(id: string): void {
    store.set((raw: unknown) => parseProjects(raw).filter((p) => p.id !== id));
  },
};
