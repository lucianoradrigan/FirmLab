// Etapa 19.5: tells, from frame times alone, when a stage has drawn under `minFps` for `forMs`
// in a row. Counted in windows of `windowMs`; a gap longer than `pauseMs` (a hidden tab, a stage
// scrolled away: the frame loop stops) starts over instead of counting as slow. Fires once.
export class FpsWatch {
  #start: number | null = null;
  #frames = 0;
  #last: number | null = null;
  #lowSince: number | null = null;
  #fired = false;

  readonly minFps: number;
  readonly forMs: number;
  readonly windowMs: number;
  readonly pauseMs: number;

  constructor(minFps = 24, forMs = 3000, windowMs = 500, pauseMs = 5000) {
    this.minFps = minFps;
    this.forMs = forMs;
    this.windowMs = windowMs;
    this.pauseMs = pauseMs;
  }

  /** One drawn frame at `now` (ms). True once: the moment the rate has stayed low for long enough. */
  frame(now: number): boolean {
    if (this.#fired) return false;
    if (this.#last !== null && now - this.#last > this.pauseMs) {
      this.#start = null;
      this.#lowSince = null;
    }
    this.#last = now;
    if (this.#start === null) {
      this.#start = now;
      this.#frames = 0;
      return false;
    }
    this.#frames++;
    const span = now - this.#start;
    if (span < this.windowMs) return false;
    const fps = (this.#frames * 1000) / span;
    if (fps < this.minFps) {
      this.#lowSince ??= this.#start;
      if (now - this.#lowSince >= this.forMs) {
        this.#fired = true;
        return true;
      }
    } else this.#lowSince = null;
    this.#start = now;
    this.#frames = 0;
    return false;
  }
}
