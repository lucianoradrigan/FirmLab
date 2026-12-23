// Línea T, T3.1: a UART line between two ends that do not share a clock. The transmitter draws a
// waveform with its own bit time; the receiver finds the falling edge of the start bit and samples
// with its own clock, as the ATmega328P's USART does (DS40002061B, 20.8.1 to 20.8.3): 16 samples per
// bit, or 8 in double speed, the majority of the three in the middle (8, 9 and 10, or 4, 5 and 6),
// the first stop bit only, and a new start looked for right after it.
//
// Nothing here is drawn by lot: a wrong speed gives garbage because the samples fall in the wrong
// bits. Jitter is the exception, off unless asked for and then repeatable by its seed.

export interface UartFormat {
  readonly baud: number;
  /** 5 to 9; the courses use 7 and 8. */
  readonly dataBits: number;
  readonly parity: "none" | "even" | "odd";
  readonly stopBits: 1 | 2;
}
export interface UartEnd {
  readonly format: UartFormat;
  /** How far its clock is off, in parts per million. */
  readonly ppm?: number;
  readonly oversampling: 8 | 16;
  /** Bytes it can hold unread (UART_FIFO). */
  readonly fifo: number;
}
export type UartError = "framing" | "parity" | "overrun" | "break";
export interface UartRxByte {
  readonly value: number;
  /** When its stop bit was judged. */
  readonly atUs: number;
  readonly errors: readonly UartError[];
}
export interface TransmitOptions {
  readonly startUs: number;
  /** Each edge moves by up to this much, either way. */
  readonly jitterNs?: number;
  readonly seed?: number;
  /** After the bytes, the line held low this many of the transmitter's bits (a break). */
  readonly breakBits?: number;
}

/** One sample the receiver took, for the panel that draws them. */
export interface UartSample {
  readonly atUs: number;
  readonly level: 0 | 1;
  /** Which bit of the frame it voted for: 0 the start, then the data, the parity and the stop. */
  readonly bit: number;
}
export interface UartEdge {
  readonly atUs: number;
  readonly level: 0 | 1;
}
export interface UartTrace {
  readonly bytes: readonly UartRxByte[];
  readonly edges: readonly UartEdge[];
  readonly samples: readonly UartSample[];
}

export const EIGHT_N_ONE = (baud: number): UartFormat => ({ baud, dataBits: 8, parity: "none", stopBits: 1 });

/** What each chip holds before a byte is lost. */
export const UART_FIFO = {
  /**
   * ATmega328P: a two-character buffer and one more waiting in the shift register; the next start bit
   * loses a frame (DS40002061B, 20.7.4, Data OverRun).
   */
  atmega328p: 3,
  /** ESP32-S3: 128 bytes (ESP-IDF, soc_caps.h, SOC_UART_FIFO_LEN). */
  esp32s3: 128,
  /** STM32G474: 8 with the FIFO on (STM32CubeG4, stm32g4xx_hal_uart_ex.c, RX_FIFO_DEPTH). */
  stm32g474: 8,
} as const;

export const bitUs = (end: Pick<UartEnd, "format" | "ppm">): number => 1e6 / (end.format.baud * (1 + (end.ppm ?? 0) / 1e6));
/** Bits on the line per byte, start and stop included. */
export const frameBits = (f: UartFormat): number => 1 + f.dataBits + (f.parity === "none" ? 0 : 1) + f.stopBits;
/** How long a byte takes. */
export const byteUs = (end: Pick<UartEnd, "format" | "ppm">): number => frameBits(end.format) * bitUs(end);

/** "8N1", "7E2"… */
export const formatName = (f: UartFormat): string => `${f.dataBits}${{ none: "N", even: "E", odd: "O" }[f.parity]}${f.stopBits}`;

const ones = (n: number): number => {
  let c = 0;
  for (let v = n; v; v >>= 1) c += v & 1;
  return c;
};
const parityBit = (value: number, parity: "even" | "odd"): 0 | 1 => (((ones(value) & 1) ^ (parity === "odd" ? 1 : 0)) as 0 | 1);

/** The levels of a byte's frame, in the order they go out. */
export function frameLevels(value: number, f: UartFormat): (0 | 1)[] {
  const data = value & ((1 << f.dataBits) - 1);
  const out: (0 | 1)[] = [0];
  for (let i = 0; i < f.dataBits; i++) out.push(((data >> i) & 1) as 0 | 1);
  if (f.parity !== "none") out.push(parityBit(data, f.parity));
  for (let i = 0; i < f.stopBits; i++) out.push(1);
  return out;
}

/** mulberry32: small, seeded, the same everywhere. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The line's edges for these bytes, one frame after another. Idle is high. */
function waveform(bytes: Uint8Array, tx: UartEnd, opts: TransmitOptions): UartEdge[] {
  const bit = bitUs(tx);
  const rnd = opts.jitterNs ? random(opts.seed ?? 1) : null;
  const edges: UartEdge[] = [];
  let level: 0 | 1 = 1;
  let n = 0;
  let last = -Infinity;
  const put = (l: 0 | 1, bits: number) => {
    if (l !== level) {
      const jitter = rnd ? ((rnd() * 2 - 1) * (opts.jitterNs ?? 0)) / 1000 : 0;
      last = Math.max(last, opts.startUs + n * bit + jitter);
      edges.push({ atUs: last, level: l });
      level = l;
    }
    n += bits;
  };
  for (const value of bytes) for (const l of frameLevels(value, tx.format)) put(l, 1);
  if (opts.breakBits) {
    put(0, opts.breakBits);
    put(1, 1);
  }
  return edges;
}

/** What a receiver with its own clock makes of a line, with every sample it voted with. */
export function trace(bytes: Uint8Array, tx: UartEnd, rx: UartEnd, opts: TransmitOptions): UartTrace {
  return receive(bytes, tx, rx, opts, true);
}

function receive(bytes: Uint8Array, tx: UartEnd, rx: UartEnd, opts: TransmitOptions, keep: boolean): UartTrace {
  const edges = waveform(bytes, tx, opts);
  const out: UartRxByte[] = [];
  const samples: UartSample[] = [];
  const tick = bitUs(rx) / rx.oversampling;
  // The three samples in the middle, counting the first low one as 1.
  const first = rx.oversampling === 16 ? 8 : 4;
  const f = rx.format;
  let e = 0; // edges at or before the last time looked at
  const levelAt = (t: number): 0 | 1 => {
    while (e < edges.length && (edges[e]?.atUs ?? 0) <= t) e++;
    return e === 0 ? 1 : (edges[e - 1]?.level ?? 1);
  };
  // The receiver's clock runs on its own, from its own zero: ticks are whole numbers of it.
  let k = Math.ceil(opts.startUs / tick) - rx.oversampling;
  let wasHigh = true;
  while (true) {
    // The next falling edge, seen at a tick. An idle line is skipped, not walked.
    const level = levelAt(k * tick);
    if (level === 1) {
      const next = edges[e];
      if (!next) break;
      k = Math.max(k + 1, Math.ceil(next.atUs / tick));
      wasHigh = true;
      continue;
    }
    if (!wasHigh) {
      // Still low after a frame (a break): it must rise before another start.
      const next = edges[e];
      if (!next) break;
      k = Math.max(k + 1, Math.ceil(next.atUs / tick));
      continue;
    }
    const start = k; // sample 1 of the start bit
    const vote = (bit: number): 0 | 1 => {
      let high = 0;
      for (let i = 0; i < 3; i++) {
        const at = (start + bit * rx.oversampling + first - 1 + i) * tick;
        const l = levelAt(at);
        if (keep) samples.push({ atUs: at, level: l, bit });
        high += l;
      }
      return high >= 2 ? 1 : 0;
    };
    if (vote(0) === 1) {
      // A spike, not a start bit.
      if (keep) samples.length -= 3;
      k = start + first + 2;
      continue;
    }
    let value = 0;
    let bit = 1;
    for (let i = 0; i < f.dataBits; i++, bit++) value |= vote(bit) << i;
    const errors: UartError[] = [];
    let parity: 0 | 1 = 0;
    if (f.parity !== "none") {
      parity = vote(bit++);
      if (parity !== parityBit(value, f.parity)) errors.push("parity");
    }
    const stop = vote(bit);
    if (stop === 0) {
      errors.push("framing");
      if (value === 0 && parity === 0) errors.push("break");
    }
    const end = start + bit * rx.oversampling + first + 1;
    out.push({ value, atUs: end * tick, errors });
    // A new start can begin right there; a line still low since the data is not one. The last sample of
    // a good stop bit, when it is already low, is the first of the next start: the limits of table
    // 20-2 (+4.58 / −4.54 %) assume no sample is lost between frames. Starting one later, a run of
    // frames would only stand +3.9 %.
    k = stop === 1 && levelAt(end * tick) === 0 ? end : end + 1;
    wasHigh = stop === 1;
  }
  return { bytes: out, edges, samples };
}

/** The bytes a receiver gets, each with what went wrong. It reads every one in time (see UartFifo). */
export function transmit(bytes: Uint8Array, tx: UartEnd, rx: UartEnd, opts: TransmitOptions): readonly UartRxByte[] {
  return receive(bytes, tx, rx, opts, false).bytes;
}

/** What waits to be read. A byte that arrives when it is full is lost, and counted. */
export class UartFifo {
  private readonly held: UartRxByte[] = [];
  readonly capacity: number;
  overruns = 0;
  private lost = false;

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  push(b: UartRxByte): boolean {
    if (this.held.length >= this.capacity) {
      this.overruns++;
      this.lost = true;
      return false;
    }
    // The flag goes with the first byte that gets in after the loss, as DOR does.
    this.held.push(this.lost ? { ...b, errors: [...b.errors, "overrun"] } : b);
    this.lost = false;
    return true;
  }

  read(): UartRxByte | undefined {
    return this.held.shift();
  }

  get length(): number {
    return this.held.length;
  }
}

/**
 * Whether two ends understand each other with nothing to spare on either side: the same frame and
 * speeds within 3 %, under the limit of the datasheet for 8 bits at 8 samples (3.9 %, table 20-3).
 */
export function sameLine(a: UartFormat, b: UartFormat): boolean {
  return a.dataBits === b.dataBits && a.parity === b.parity && Math.abs(a.baud / b.baud - 1) <= 0.03;
}
