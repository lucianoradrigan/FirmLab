// Etapa 17.4: the model a guided step fixes ("this step uses BMI270 · shaken"), so its automatic
// check sees the same data every time. The step on screen sets it; the sensor panels follow it.
import { useEffect, useSyncExternalStore } from "react";

export interface PinnedModel {
  /** The model's id (packs/components/<sensor>/models/<id>). */
  readonly model: string;
  /** The seed of its run; a step that fixes a model fixes its noise too. */
  readonly seed?: number;
}

let pinned: PinnedModel | null = null;
const listeners = new Set<() => void>();

export const pinnedModel = {
  get: (): PinnedModel | null => pinned,
  set(next: PinnedModel | null): void {
    if (pinned?.model === next?.model && pinned?.seed === next?.seed) return;
    pinned = next;
    for (const l of listeners) l();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export const usePinnedModel = (): PinnedModel | null => useSyncExternalStore(pinnedModel.subscribe, pinnedModel.get, pinnedModel.get);

/** Pins a model while the calling step is on screen, and lets it go when the step changes. */
export function usePinModel(model: PinnedModel | undefined): void {
  const id = model?.model;
  const seed = model?.seed;
  useEffect(() => {
    pinnedModel.set(id === undefined ? null : { model: id, ...(seed === undefined ? {} : { seed }) });
    return () => pinnedModel.set(null);
  }, [id, seed]);
}
