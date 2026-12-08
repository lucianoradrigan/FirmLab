import { useEffect, useSyncExternalStore } from "react";

// What the screens publish for the assistant: the emulator its serial tail and failed builds,
// the KiCad check its report. A screen clears its part when it goes away.

export interface PublishedScreen {
  readonly serial: string;
  readonly build: string;
  readonly drc: string;
}

const EMPTY: PublishedScreen = { serial: "", build: "", drc: "" };
let state: PublishedScreen = EMPTY;
const listeners = new Set<() => void>();

export const screenContext = {
  get: (): PublishedScreen => state,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  publish: (part: keyof PublishedScreen, value: string) => {
    if (state[part] === value) return;
    state = { ...state, [part]: value };
    for (const l of listeners) l();
  },
  reset: () => {
    state = EMPTY;
    for (const l of listeners) l();
  },
};

export const usePublishedScreen = (): PublishedScreen =>
  useSyncExternalStore(screenContext.subscribe, screenContext.get, screenContext.get);

/** Publishes one part while the calling screen is mounted, and clears it when it goes away. */
export function usePublishScreen(part: keyof PublishedScreen, value: string): void {
  useEffect(() => {
    screenContext.publish(part, value);
  }, [part, value]);
  useEffect(() => () => screenContext.publish(part, ""), [part]);
}
