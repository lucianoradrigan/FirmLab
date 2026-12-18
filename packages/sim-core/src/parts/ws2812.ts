// Etapa 23.2: a WS2812B strip read from the pulses on its data line. Times from the WS2812B sheet
// (Data transfer time): T0H 0.4 µs and T1H 0.8 µs, each ±150 ns; a bit lasts 1.25 µs ±600 ns; a low
// longer than 50 µs latches what was sent (newer revisions ask for 280 µs: «por verificar» on yours).
// Each LED keeps the first 24 bits (green, red, blue, high bit first) and passes the rest on.

export interface Ws2812Timing {
  readonly t0h: readonly [number, number];
  readonly t1h: readonly [number, number];
  readonly bit: readonly [number, number];
  readonly resetNs: number;
}

export const WS2812B_TIMING: Ws2812Timing = { t0h: [250, 550], t1h: [650, 950], bit: [650, 1850], resetNs: 50_000 };

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** Why a frame was not decoded cleanly; `ns` is the time that broke the rule. */
export type Ws2812Problem =
  | { readonly kind: "high"; readonly ns: number }
  | { readonly kind: "bit"; readonly ns: number }
  | { readonly kind: "gap"; readonly ns: number }
  | { readonly kind: "partial"; readonly bits: number };

export interface Ws2812Frame {
  readonly leds: readonly Rgb[];
  readonly problems: readonly Ws2812Problem[];
}

/**
 * Feed it each edge of the data line with its time in ns; it calls `onFrame` when a low longer than
 * the reset time latches a frame (or on `flush`, the line resting low).
 */
export class Ws2812Decoder {
  private bits: number[] = [];
  private problems: Ws2812Problem[] = [];
  private riseAt: number | null = null;
  private fallAt: number | null = null;
  private highNs = 0;
  private level: 0 | 1 = 0;

  private readonly onFrame: (frame: Ws2812Frame) => void;
  private readonly timing: Ws2812Timing;

  constructor(onFrame: (frame: Ws2812Frame) => void, timing: Ws2812Timing = WS2812B_TIMING) {
    this.onFrame = onFrame;
    this.timing = timing;
  }

  edge(level: 0 | 1, atNs: number): void {
    if (level === this.level) return;
    this.level = level;
    if (level === 1) {
      if (this.riseAt !== null && this.fallAt !== null) {
        const low = atNs - this.fallAt;
        if (low >= this.timing.resetNs) this.latch();
        else {
          this.bit(this.highNs, atNs - this.riseAt);
          if (atNs - this.riseAt > this.timing.bit[1]) this.problems.push({ kind: "gap", ns: Math.round(low) });
        }
      }
      this.riseAt = atNs;
      this.fallAt = null;
    } else if (this.riseAt !== null) {
      this.fallAt = atNs;
      this.highNs = atNs - this.riseAt;
    }
  }

  /** The line has been low since the last fall until `atNs`: latch if long enough. */
  idle(atNs: number): void {
    if (this.level === 0 && this.fallAt !== null && atNs - this.fallAt >= this.timing.resetNs) this.latch();
  }

  private bit(high: number, period: number): void {
    const [a0, b0] = this.timing.t0h;
    const [a1, b1] = this.timing.t1h;
    if (high >= a0 && high <= b0) this.bits.push(0);
    else if (high >= a1 && high <= b1) this.bits.push(1);
    else {
      this.problems.push({ kind: "high", ns: Math.round(high) });
      this.bits.push(high > (b0 + a1) / 2 ? 1 : 0);
    }
    if (period < this.timing.bit[0]) this.problems.push({ kind: "bit", ns: Math.round(period) });
  }

  private latch(): void {
    // The last bit has no following rise: its period is unknown, its high time is enough.
    if (this.riseAt !== null && this.fallAt !== null) this.bit(this.highNs, this.timing.bit[0]);
    const bits = this.bits;
    const leds: Rgb[] = [];
    for (let i = 0; i + 24 <= bits.length; i += 24) {
      const byte = (k: number) => bits.slice(i + k * 8, i + k * 8 + 8).reduce((acc, b) => (acc << 1) | b, 0);
      leds.push({ g: byte(0), r: byte(1), b: byte(2) });
    }
    if (bits.length % 24 !== 0) this.problems.push({ kind: "partial", bits: bits.length });
    if (bits.length > 0) this.onFrame({ leds, problems: dedupe(this.problems) });
    this.bits = [];
    this.problems = [];
    this.riseAt = null;
    this.fallAt = null;
  }
}

/** One problem of each kind is enough to explain a frame. */
function dedupe(problems: readonly Ws2812Problem[]): Ws2812Problem[] {
  const seen = new Set<string>();
  return problems.filter((p) => (seen.has(p.kind) ? false : (seen.add(p.kind), true)));
}

/** A strip's LEDs after a frame: the frame's colours, the rest as they were. */
export function applyFrame(strip: readonly Rgb[], frame: Ws2812Frame): Rgb[] {
  return strip.map((led, i) => frame.leds[i] ?? led);
}

/** Estimated current, mA, at `perLedMa` per LED at full white (illustrative). */
export function stripCurrentMa(leds: readonly Rgb[], perLedMa = 60): number {
  return Math.round(leds.reduce((sum, c) => sum + ((c.r + c.g + c.b) / (3 * 255)) * perLedMa, 0));
}
