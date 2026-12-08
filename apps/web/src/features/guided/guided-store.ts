import { createPersistentStore } from "@/lib/storage";

// Which step of each guided lab the student is on (Etapa 13.5), by lesson (and variant). The
// steps' own "done" marks are the lesson ticks (progress-store), so progress counts them as before.
export const guidedAt = createPersistentStore<Readonly<Record<string, number>>>("firmlab-guided-at", {});

export const setGuidedAt = (lesson: string, index: number): void =>
  guidedAt.set((prev) => ({ ...prev, [lesson]: index }));
