import { useSyncExternalStore } from "react";
import { type AvatarMoment, type AvatarMomentKind, MOMENT_MS } from "./avatar-state";

// The one-shot moments any screen can give PhD Radrigan (Etapa 13.10): a guided step passes its
// check or a build succeeds (happy), a build or a check fails (concerned), the panel opens for
// the first time today (waving). One store, so the chat's avatar and the small faces beside a
// hint react to the same moment; it clears itself when the moment is over, so a one-shot state
// goes back on its own.

let current: AvatarMoment | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

export const avatarMoments = {
  play(kind: AvatarMomentKind): void {
    clearTimeout(timer);
    current = { kind, at: Date.now() };
    timer = setTimeout(() => {
      current = null;
      emit();
    }, MOMENT_MS[kind]);
    emit();
  },
  current: (): AvatarMoment | null => current,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** The moment playing now, or null. */
export const usePlayingMoment = (): AvatarMoment | null =>
  useSyncExternalStore(avatarMoments.subscribe, avatarMoments.current, () => null);
