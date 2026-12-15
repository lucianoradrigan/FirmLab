import type { I2cLogEntry } from "@firmlab/sim-core/protocol";

// Etapa 18.6: the I²C transaction log of an emulated sensor lab, as pure functions: a bounded
// list (the newest kept), a filter by device, and the short text PhD Radrigan gets as context.

/** How many rows the log may show; the student picks one. */
export const I2C_LOG_LIMITS = [50, 200, 1000] as const;
export type I2cLogLimit = (typeof I2C_LOG_LIMITS)[number];

/** The most rows kept in memory, whatever the view shows. */
export const I2C_LOG_KEEP = 1000;

export interface I2cLogState {
  readonly entries: readonly I2cLogEntry[];
  /** Transactions the engine left out of its batches, or that fell off the end of the list. */
  readonly dropped: number;
}

export const EMPTY_I2C_LOG: I2cLogState = { entries: [], dropped: 0 };

/** Adds a batch, keeping the newest `keep`. */
export function appendI2cLog(state: I2cLogState, entries: readonly I2cLogEntry[], dropped = 0, keep = I2C_LOG_KEEP): I2cLogState {
  const all = [...state.entries, ...entries];
  const cut = Math.max(0, all.length - keep);
  return { entries: cut > 0 ? all.slice(cut) : all, dropped: state.dropped + dropped + cut };
}

/** The rows on screen: one device (or all), the newest `limit`, oldest first. */
export function visibleI2cLog(entries: readonly I2cLogEntry[], address: number | null, limit: number): readonly I2cLogEntry[] {
  const shown = address === null ? entries : entries.filter((e) => e.address === address);
  return shown.slice(Math.max(0, shown.length - limit));
}

/** The addresses seen, in order, for the device filter. */
export function i2cLogAddresses(entries: readonly I2cLogEntry[]): readonly number[] {
  return [...new Set(entries.map((e) => e.address))].sort((a, b) => a - b);
}

export const hex2 = (n: number): string => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

export const hexBytes = (bytes: readonly number[]): string => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");

/** Simulated ms with three decimals (µs), as the bench reports its times. */
export const formatMs = (ms: number): string => ms.toFixed(3);

/** One transaction as a line of text: "12.340 ms 0x76 R reg 0x1D ACK 80". */
export function describeI2cEntry(e: I2cLogEntry): string {
  const reg = e.reg === null ? "" : ` reg ${hex2(e.reg)}`;
  const bytes = e.bytes.length > 0 ? ` ${hexBytes(e.op === "write" ? e.bytes.slice(e.reg === null ? 0 : 1) : e.bytes)}` : "";
  return `${formatMs(e.at)} ms ${hex2(e.address)} ${e.op === "write" ? "W" : "R"}${reg} ${e.ack ? "ACK" : "NACK"}${bytes}`.trimEnd();
}

/**
 * The context for the assistant: the last `count` transactions, and how many NACKs the run had
 * (the clue to a missing wait), within `max` characters.
 */
export function describeI2cLog(state: I2cLogState, count = 24, max = 2000): string {
  if (state.entries.length === 0) return "";
  const nacks = state.entries.filter((e) => !e.ack).length;
  const head = `${state.entries.length + state.dropped} transactions, ${nacks} NACK in the last ${state.entries.length}.`;
  const lines = state.entries.slice(-count).map(describeI2cEntry);
  let text = [head, ...lines].join("\n");
  while (text.length > max && lines.length > 1) {
    lines.shift();
    text = [head, ...lines].join("\n");
  }
  return text;
}
