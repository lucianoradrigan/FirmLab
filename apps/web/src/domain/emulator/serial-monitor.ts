import type { UartConfig } from "@firmlab/sim-core/protocol";
import { EIGHT_N_ONE, sameLine, transmit, type UartEnd, type UartError, type UartFormat } from "@firmlab/sim-core/serial";

// Línea T, T3.3: the monitor's end of the serial line. The program sets the board's speed and the
// student the monitor's; if they are the same the text goes through untouched, and if not, what each
// side gets is what its clock samples from the other's waveform (sim-core, uart-line.ts).

export const MONITOR_BAUDS = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 74880, 115200, 230400, 250000, 500000, 1000000] as const;

export type UartCounts = Readonly<Record<UartError, number>>;
const NO_ERRORS: UartCounts = { framing: 0, parity: 0, overrun: 0, break: 0 };

export interface MonitorState {
  readonly monitor: UartFormat;
  /** What the program set; null before it does, or if this emulator cannot tell. */
  readonly board: UartFormat | null;
  readonly mismatch: boolean;
  /** What the monitor's receiver found wrong in this run. */
  readonly counts: UartCounts;
}

/** The speed a program opens its port at, read in its code: Serial.begin(9600). */
export function openedBaud(sources: Iterable<string>): number | null {
  for (const source of sources) {
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const baud = Number(/\bSerial\w*\.begin\(\s*(\d+)/.exec(code)?.[1]);
    if (baud > 0) return baud;
  }
  return null;
}

const end = (format: UartFormat): UartEnd => ({ format, oversampling: 16, fifo: 128 });
const encoder = new TextEncoder();
/** A monitor shows what is not ASCII, or came with an error in its frame, as a replacement mark. */
const shown = (value: number): string => (value === 9 || value === 10 || value === 13 || (value >= 32 && value < 127) ? String.fromCharCode(value) : "\ufffd");

export class SerialMonitor {
  private state: MonitorState;
  private chosen = false;
  private readonly listeners = new Set<() => void>();

  constructor(baud: number) {
    this.state = { monitor: EIGHT_N_ONE(baud), board: null, mismatch: false, counts: NO_ERRORS };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = (): MonitorState => this.state;

  private set(next: Partial<MonitorState>): void {
    const s = { ...this.state, ...next };
    this.state = { ...s, mismatch: s.board !== null && !sameLine(s.board, s.monitor) };
    for (const l of this.listeners) l();
  }

  /** The speed of the lab's program, until the student chooses one. */
  preset(baud: number): void {
    if (!this.chosen && baud !== this.state.monitor.baud) this.set({ monitor: { ...this.state.monitor, baud } });
  }

  choose(format: Partial<UartFormat>): void {
    this.chosen = true;
    this.set({ monitor: { ...this.state.monitor, ...format }, counts: NO_ERRORS });
  }

  /** A new run: the board has not opened its port yet. */
  begin(): void {
    this.set({ board: null, counts: NO_ERRORS });
  }

  configured({ baud, dataBits, parity, stopBits }: UartConfig): void {
    this.set({ board: { baud, dataBits, parity, stopBits } });
  }

  /** What the monitor shows of what the board sent. */
  hear(text: string): string {
    const { board, monitor, mismatch, counts } = this.state;
    if (!board || !mismatch) return text;
    const got = transmit(encoder.encode(text), end(board), end(monitor), { startUs: 0 });
    const next = { ...counts };
    for (const b of got) for (const e of b.errors) next[e]++;
    if (got.some((b) => b.errors.length)) this.set({ counts: next });
    return got.map((b) => (b.errors.length ? "\ufffd" : shown(b.value))).join("");
  }

  /** What the board gets of what the student typed. */
  say(text: string): string {
    const { board, monitor, mismatch } = this.state;
    if (!board || !mismatch) return text;
    // The protocol carries text: a byte above 127 goes as the character of that number.
    return transmit(encoder.encode(text), end(monitor), end(board), { startUs: 0 })
      .map((b) => String.fromCharCode(b.value))
      .join("");
  }
}
