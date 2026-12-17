// Etapa 18.9: the power meter of an emulator run. It adds up, in simulated time, how long each
// part spent in each of its states: the CPU (active, a sleep mode, waiting in a delay) as the
// engine sets it, and each sensor on the I²C bus as its register model says. It knows no
// currents: the page turns states into milliamps with the datasheets' figures
// (apps/web domain/emulator/power-meter.ts), so the engines only say what the chips did.
//
// A sensor's state is a timeline, not a value, because the clock jumps: one delay of 1 s may hold
// the end of a 16 ms measurement. powerSpans() gives the states from its last register change
// on, each with the simulated time (µs) it lasts until; the last one lasts until further notice.

/** One state of a part, until `until` µs of simulated time (Infinity: until further notice). */
export interface PowerSpan {
  readonly state: string;
  readonly until: number;
}

/** What a part spent in one state: simulated ms, and how many times it entered it. */
export interface PowerStateTotal {
  readonly ms: number;
  readonly entries: number;
}

export interface PowerPartSnapshot {
  /** "cpu", or "i2c:0x76" for the sensor at that address. */
  readonly key: string;
  /** The engine ("avr8js", "wasm") for the CPU, the model ("bme688") for a sensor. */
  readonly model: string;
  readonly states: Readonly<Record<string, PowerStateTotal>>;
}

/** Everything so far: `at` is the simulated ms it covers, from the run's start. */
export interface PowerSnapshot {
  readonly at: number;
  readonly parts: readonly PowerPartSnapshot[];
}

interface Part {
  readonly model: string;
  readonly spans: () => readonly PowerSpan[] | null;
  last: string | null;
  readonly totals: Map<string, { us: number; entries: number }>;
}

export class PowerLedger {
  private readonly now: () => number;
  private readonly start: number;
  private t: number;
  private readonly parts = new Map<string, Part>();
  private readonly fixed = new Map<string, string>();

  /** `now`: the simulated clock, in µs (the I²C bus's). */
  constructor(now: () => number) {
    this.now = now;
    this.start = now();
    this.t = this.start;
  }

  /** A part whose state is a timeline: a sensor model (null: it says nothing about power). */
  track(key: string, model: string, spans: () => readonly PowerSpan[] | null): void {
    this.advance();
    this.parts.set(key, { model, spans, last: null, totals: new Map() });
  }

  /** A part whose state the engine sets, from now on: the CPU. */
  setState(key: string, model: string, state: string): void {
    this.advance();
    if (!this.parts.has(key)) this.parts.set(key, { model, spans: () => this.spansOf(key), last: null, totals: new Map() });
    this.fixed.set(key, state);
  }

  /** The state the engine set last for a part (null before any). */
  state(key: string): string | null {
    return this.fixed.get(key) ?? null;
  }

  private spansOf(key: string): readonly PowerSpan[] {
    const state = this.fixed.get(key);
    return state === undefined ? [] : [{ state, until: Infinity }];
  }

  /**
   * Adds the time since the last call to each part's states. The bus calls it before a device
   * sees a byte, so a register write that changes a state is counted from that moment.
   */
  advance(): void {
    const to = this.now();
    if (to <= this.t) return;
    for (const part of this.parts.values()) {
      let from = this.t;
      for (const span of part.spans() ?? []) {
        if (span.until <= from) continue;
        const end = Math.min(to, span.until);
        const total = part.totals.get(span.state) ?? { us: 0, entries: 0 };
        total.us += end - from;
        if (part.last !== span.state) total.entries++;
        part.totals.set(span.state, total);
        part.last = span.state;
        from = end;
        if (from >= to) break;
      }
    }
    this.t = to;
  }

  snapshot(): PowerSnapshot {
    this.advance();
    const parts: PowerPartSnapshot[] = [];
    for (const [key, part] of this.parts) {
      if (part.totals.size === 0) continue;
      const states: Record<string, PowerStateTotal> = {};
      for (const [state, total] of part.totals) states[state] = { ms: Math.round(total.us) / 1000, entries: total.entries };
      parts.push({ key, model: part.model, states });
    }
    return { at: Math.round(this.t - this.start) / 1000, parts };
  }
}

/** A sensor's key in the ledger. */
export const i2cPowerKey = (address: number): string => `i2c:0x${address.toString(16).padStart(2, "0")}`;
