import { useState } from "react";

// Etapa 26.4: undo and redo for a project: every change (a connection, a part, a block moved, the
// layout put back in order) can be taken back and redone. Typing a name or a program is one step
// per pause, not per key.

export interface UndoHistory<T> {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Before a change: the value it changes. `key`: changes of one kind in a row are one step. */
  readonly record: (before: T, key?: string) => void;
  /** The value to go back to (and remembers `current` for redo), or undefined. */
  readonly undo: (current: T) => T | undefined;
  readonly redo: (current: T) => T | undefined;
}

interface Stacks<T> {
  readonly owner: string;
  readonly back: readonly T[];
  readonly ahead: readonly T[];
  readonly last?: { readonly key: string; readonly at: number };
}

/** How long a pause makes a new step when typing (ms). */
export const STEP_PAUSE = 1000;
const LIMIT = 100;

/** `owner`: the project; another one starts an empty history. */
export function useUndo<T>(owner: string): UndoHistory<T> {
  const [s, setS] = useState<Stacks<T>>({ owner, back: [], ahead: [] });
  // Another project: its own history (React's "adjust state on a prop change").
  if (s.owner !== owner) setS({ owner, back: [], ahead: [] });
  return {
    canUndo: s.back.length > 0,
    canRedo: s.ahead.length > 0,
    record: (before, key) => {
      const now = Date.now();
      setS((x) => {
        if (key && x.last?.key === key && now - x.last.at < STEP_PAUSE) return { ...x, last: { key, at: now } };
        return { owner: x.owner, back: [...x.back, before].slice(-LIMIT), ahead: [], ...(key ? { last: { key, at: now } } : {}) };
      });
    },
    undo: (current) => {
      const prev = s.back[s.back.length - 1];
      if (prev === undefined) return undefined;
      setS({ owner: s.owner, back: s.back.slice(0, -1), ahead: [...s.ahead, current] });
      return prev;
    },
    redo: (current) => {
      const next = s.ahead[s.ahead.length - 1];
      if (next === undefined) return undefined;
      setS({ owner: s.owner, back: [...s.back, current], ahead: s.ahead.slice(0, -1) });
      return next;
    },
  };
}
