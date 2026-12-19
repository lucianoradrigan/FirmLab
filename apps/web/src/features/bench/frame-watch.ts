// Etapa 28.1 (Parte B): when is the 3D bench too slow for this machine? The bench draws on demand,
// so counting frames per second also counted the quiet moments: a pointer moved slowly over the
// bench (a frame every few hundred ms) read as «under 8 frames a second» and the bench fell back to
// 2D on any machine. What tells is how long a frame waits from being asked for to being drawn: on
// a machine that keeps up it is one refresh (~16 ms), however few frames are asked for; on one that
// doesn't, every frame waits for the one before (and its own drawing counts).

/** A frame that waits longer than this is slow (under 8 frames a second). */
export const SLOW_WAIT_MS = 125;
/** Slow frames in a row that add up to this long (and are at least `SLOW_FRAMES`) mean 2D: on a
 *  machine drawing 1 frame a second that is 2 s, at 5 frames a second 1.6 s. */
export const SLOW_FOR_MS = 1500;
export const SLOW_FRAMES = 3;

export interface FrameWatch {
  /** Slow frames in a row, and how long they waited altogether. */
  readonly slow: number;
  readonly slowMs: number;
}

export const FRAME_WATCH_START: FrameWatch = { slow: 0, slowMs: 0 };

/** The next state after a frame that waited `waitMs`, and whether the bench should go 2D now. */
export function watchFrame(w: FrameWatch, waitMs: number): { readonly next: FrameWatch; readonly tooSlow: boolean } {
  if (waitMs <= SLOW_WAIT_MS) return { next: FRAME_WATCH_START, tooSlow: false };
  const next = { slow: w.slow + 1, slowMs: w.slowMs + waitMs };
  return { next, tooSlow: next.slow >= SLOW_FRAMES && next.slowMs >= SLOW_FOR_MS };
}
