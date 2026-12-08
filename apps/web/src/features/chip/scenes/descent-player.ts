import { easeInOut } from "@/lib/scroll-progress";

// The descent as a player (Etapa 15.6): it no longer follows the page's scroll. Each step is an
// eased move of the scene between two layers, and the autoplay waits on each layer long enough to
// read its card. Pure.

/** How long the scene takes to move from one layer to the next (the explosion), in ms. */
export const MOVE_MS = 1600;
/** How long the autoplay stays on a layer once the move ends, in ms. */
export const DWELL_MS = 3400;

export interface Tween {
  readonly from: number;
  readonly to: number;
  readonly start: number;
}

/** Where the scene is, `now` ms into a tween (eased in and out; at `to` once the move ends). */
export function tweenAt(tween: Tween, now: number, moveMs = MOVE_MS): number {
  const span = Math.abs(tween.to - tween.from);
  // A jump of several layers takes a little longer, never more than twice a single move.
  const duration = moveMs * Math.min(2, Math.max(1, Math.sqrt(span)));
  return tween.from + (tween.to - tween.from) * easeInOut((now - tween.start) / duration);
}

/** A tween to a new layer, from wherever the scene is now (a step mid-move does not jump). */
export function retarget(tween: Tween, to: number, now: number): Tween {
  return { from: tweenAt(tween, now), to, start: now };
}

/** The layer the autoplay goes to next, or null at the last one (it stops there). */
export function nextLayer(layer: number, layers: number): number | null {
  return layer + 1 < layers ? layer + 1 : null;
}
