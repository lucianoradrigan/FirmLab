import { createPersistentStore, useStore } from "@/lib/storage";
import type { Verdict } from "@firmlab/sim-core/sensors";

// Etapa 17.6: the models a student made with the wizard, kept in this browser. The key starts
// with "firmlab", so the progress file (platform/progress-file.ts) carries them to another laptop.
// A capture's CSV is kept up to 512 KB; a bigger one is left out (the model is kept) and the
// export says so.

export const SAVED_MODELS_KEY = "firmlab-sensor-models";
export const SAVED_CSV_MAX = 512 * 1024;

export interface SavedModel {
  readonly id: string;
  readonly sensor: string;
  readonly saved: string;
  readonly verdict: Verdict;
  /** The contract's files, by path; data.csv files missing when they were too big to keep. */
  readonly files: Readonly<Record<string, string>>;
  readonly csvLeftOut: boolean;
}

export const savedModels = createPersistentStore<Readonly<Record<string, SavedModel>>>(SAVED_MODELS_KEY, {});

export const useSavedModels = () => useStore(savedModels);

/** Keeps a model (replacing one with the same id), without CSVs too big for the browser. */
export function saveModel(model: Omit<SavedModel, "csvLeftOut" | "files"> & { readonly files: Readonly<Record<string, string>> }): SavedModel {
  const files: Record<string, string> = {};
  let csvLeftOut = false;
  for (const [path, text] of Object.entries(model.files)) {
    if (path.endsWith(".csv") && text.length > SAVED_CSV_MAX) csvLeftOut = true;
    else files[path] = text;
  }
  const saved: SavedModel = { ...model, files, csvLeftOut };
  savedModels.set((prev) => ({ ...prev, [model.id]: saved }));
  return saved;
}

export function deleteModel(id: string): void {
  savedModels.set((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id)));
}
