import { bitUs, formatName, frameBits, frameLevels, trace, transmit, UART_FIFO, type UartError, UartFifo, type UartFormat, type UartTrace } from "@firmlab/sim-core/serial";

// Línea T, T3.4: the experiment of the UART panel: some bytes, two ends and what the receiver makes
// of them. Pure: the panel draws it and exports it.

export type UartChip = keyof typeof UART_FIFO;
export interface UartExperiment {
  readonly text: string;
  readonly tx: UartFormat;
  readonly rx: UartFormat;
  /** The sender's clock error, in percent. */
  readonly drift: number;
  readonly chip: UartChip;
  /** Whether the program reads each byte as it comes; if not, the FIFO fills. */
  readonly reads: boolean;
  readonly sendBreak: boolean;
}
export interface UartRow {
  readonly n: number;
  readonly atUs: number;
  readonly value: number;
  readonly errors: readonly UartError[];
  /** It found the FIFO full. */
  readonly lost: boolean;
}
export interface UartResult {
  readonly sent: Uint8Array;
  readonly rows: readonly UartRow[];
  readonly counts: Readonly<Record<UartError, number>>;
  /** Every byte sent, and no other, arrived. A wrong speed can also give a clean frame with another byte. */
  readonly same: boolean;
  readonly trace: UartTrace;
  /** The first frame's bits, as the sender put them. */
  readonly bits: readonly { readonly kind: "start" | "data" | "parity" | "stop"; readonly index: number; readonly level: 0 | 1; readonly atUs: number }[];
  readonly bitUs: number;
}

export const MAX_BYTES = 200;

export function runExperiment(x: UartExperiment): UartResult {
  const sent = new TextEncoder().encode(x.text).slice(0, MAX_BYTES);
  const tx = { format: x.tx, ppm: x.drift * 10_000, oversampling: 16, fifo: UART_FIFO[x.chip] } as const;
  const rx = { format: x.rx, oversampling: 16, fifo: UART_FIFO[x.chip] } as const;
  const opts = { startUs: 0, breakBits: x.sendBreak ? 2 * frameBits(x.tx) * Math.max(1, Math.ceil(x.tx.baud / x.rx.baud)) : 0 };
  const got = transmit(sent, tx, rx, opts);
  const fifo = new UartFifo(rx.fifo);
  const counts: Record<UartError, number> = { framing: 0, parity: 0, overrun: 0, break: 0 };
  const rows = got.map((b, n): UartRow => {
    for (const e of b.errors) counts[e]++;
    const lost = !fifo.push(b);
    if (x.reads) fifo.read();
    return { n: n + 1, atUs: b.atUs, value: b.value, errors: b.errors, lost };
  });
  counts.overrun = fifo.overruns;
  const bit = bitUs(tx);
  const levels = frameLevels(sent[0] ?? 0, x.tx);
  const parityAt = x.tx.parity === "none" ? -1 : 1 + x.tx.dataBits;
  const bits = (sent.length ? levels : []).map((level, i) => ({
    kind: i === 0 ? ("start" as const) : i <= x.tx.dataBits ? ("data" as const) : i === parityAt ? ("parity" as const) : ("stop" as const),
    index: i - 1,
    level,
    atUs: i * bit,
  }));
  // The drawing shows the first frame: only that one, and what follows, is traced sample by sample.
  const kept = rows.filter((r) => !r.lost && !r.errors.includes("break"));
  const same = kept.length === sent.length && kept.every((r, i) => r.value === sent[i]);
  return { sent, rows, counts, same, trace: trace(sent.slice(0, 3), tx, rx, { ...opts, breakBits: sent.length < 3 ? opts.breakBits : 0 }), bits, bitUs: bit };
}

const hex = (v: number) => `0x${v.toString(16).toUpperCase().padStart(2, "0")}`;

export function toCsv(r: UartResult): string {
  return ["n,at_us,value,hex,errors,lost", ...r.rows.map((b) => [b.n, b.atUs.toFixed(2), b.value, hex(b.value), b.errors.join("|"), b.lost ? 1 : 0].join(","))].join("\n") + "\n";
}

export function toJson(x: UartExperiment, r: UartResult): string {
  return `${JSON.stringify(
    { sender: { ...x.tx, name: formatName(x.tx), driftPercent: x.drift }, receiver: { ...x.rx, name: formatName(x.rx), chip: x.chip, fifo: UART_FIFO[x.chip], reads: x.reads }, sent: [...r.sent], received: r.rows, counts: r.counts },
    null,
    2,
  )}\n`;
}
