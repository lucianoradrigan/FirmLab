// Easing for the chip scenes: their keyframes and each object's part of a motion. Pure. (Until
// Etapa 15.6 the descent also followed the page's scroll from here; it is a player now:
// features/chip/scenes/descent-player.ts.)

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Cubic ease in and out, 0-1 to 0-1. */
export function easeInOut(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** How far `pos` is through the span [from, to], 0-1 (for one object's part of the motion). */
export function span(pos: number, from: number, to: number): number {
  return to === from ? (pos >= to ? 1 : 0) : clamp01((pos - from) / (to - from));
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
