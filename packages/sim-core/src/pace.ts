// Línea T, T1.2–T1.3: how an engine whose program waits (Python's sleep, the WebAssembly driver's
// delay, a held reply to QEMU) follows the pace the page asks for. The wall clock and its timer come
// from outside, so the tests move them by hand.

export interface PaceDeps {
  /** Wall-clock milliseconds. */
  now(): number;
  /** Resolves after `ms` wall-clock milliseconds. */
  timer(ms: number): Promise<void>;
}

/** Waits of simulated time that last `ms / rate` on the wall clock, whatever the rate does meanwhile. */
export class Pacer {
  private current = 1;
  private released = false;
  private wake: (() => void)[] = [];
  private readonly deps: PaceDeps;

  constructor(deps: PaceDeps) {
    this.deps = deps;
  }

  get rate(): number {
    return this.current;
  }

  set(rate: number): void {
    this.current = Math.max(0, rate);
    this.stir();
  }

  /** The run is ending: every wait, paused or not, ends now. */
  release(): void {
    this.released = true;
    this.stir();
  }

  private stir(): void {
    const wake = this.wake;
    this.wake = [];
    for (const w of wake) w();
  }

  async wait(ms: number): Promise<void> {
    let left = Math.max(0, ms);
    // At least one turn of the timer, so the page's messages come in even with a wait of 0.
    do {
      const rate = this.current;
      let wake = () => {};
      const changed = new Promise<void>((done) => {
        wake = done;
      });
      this.wake.push(wake);
      const from = this.deps.now();
      await (rate > 0 ? Promise.race([this.deps.timer(left / rate), changed]) : changed);
      this.wake = this.wake.filter((w) => w !== wake);
      // Ended by its timer (the rate stayed): the wait is over. A change: what is left, at the new one.
      if (this.current === rate && !this.released) return;
      left -= (this.deps.now() - from) * rate;
    } while (!this.released && (left > 0 || this.current === 0));
  }
}
