import { useSyncExternalStore } from "react";

// Which handbook units the student has opened (Web view) or scrolled through (Book view), kept in
// this browser like the lab ticks. Only ids, nothing else.

const KEY = "embedded-ia.theory.read";
const listeners = new Set<() => void>();
let cache: ReadonlySet<string> | null = null;

function load(): ReadonlySet<string> {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cache = new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []);
  } catch {
    cache = new Set();
  }
  return cache;
}

export const theoryProgress = {
  get: load,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  mark(course: string, unit: string) {
    const key = `${course}/${unit}`;
    const now = load();
    if (now.has(key)) return;
    cache = new Set([...now, key]);
    try {
      localStorage.setItem(KEY, JSON.stringify([...cache]));
    } catch {
      // Storage blocked: the ticks last for this visit.
    }
    for (const l of listeners) l();
  },
};

export const useTheoryProgress = (): ReadonlySet<string> =>
  useSyncExternalStore(theoryProgress.subscribe, theoryProgress.get, theoryProgress.get);
