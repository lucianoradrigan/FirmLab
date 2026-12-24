// Línea T, T3.9: a teaching model of a half-duplex RS-485 pair, not an emulation: a master asks, a
// slave answers, and one pair of wires carries both. What it is about is who drives the pair and until
// when (the driver enable pin, DE). The electrical side is reduced to four cases per instant: one
// driver, none, two that agree and two that fight (TI SLLA272D, sections 3 and 7). Frames and silences
// are those of Modbus RTU (Modbus over Serial Line V1.02, 2.5.1).
import { frameLevels, type UartFormat } from "./uart-line.ts";

/** Modbus RTU's own format: 11 bits per character (2.5.1). */
const format = (baud: number): UartFormat => ({ baud, dataBits: 8, parity: "even", stopBits: 1 });
export const RS485_CHAR_BITS = 11;

/**
 * When the master's program lowers DE: right after `write()`, which only fills a buffer; when the
 * buffer is empty, with the last character still leaving; when its stop bit has left; or a fixed time
 * after that.
 */
export type Release = "write" | "empty" | "sent" | "delay";
export interface Rs485Setup {
  readonly baud: number;
  readonly release: Release;
  /** With "delay". */
  readonly delayUs: number;
  /** Resistors that hold the pair at 1 while nobody drives it. */
  readonly bias: boolean;
  /** A and B crossed at the slave. */
  readonly swapped: boolean;
}
export type Rs485Line = "one" | "zero" | "floating" | "fight";
export interface Rs485Span {
  readonly from: number;
  readonly to: number;
  readonly line: Rs485Line;
}
export interface Rs485Char {
  readonly from: number;
  readonly sent: number;
  /** What the other end reads: null if its parity or stop bit is wrong. */
  readonly read: number | null;
  readonly ok: boolean;
}
export type Rs485Outcome = "ok" | "swapped" | "request-cut" | "fight" | "floating";
export interface Rs485Result {
  readonly outcome: Rs485Outcome;
  /** Times in bits, from the request's first start bit. */
  readonly spans: readonly Rs485Span[];
  readonly masterDrives: readonly [number, number];
  readonly slaveDrives: readonly [number, number] | null;
  readonly request: readonly Rs485Char[];
  /** Empty if the slave did not understand the request: it says nothing. */
  readonly answer: readonly Rs485Char[];
  readonly fightUs: number;
  readonly bitUs: number;
  /** The slave's silence before it answers. */
  readonly silenceUs: number;
}

/** CRC-16 of Modbus RTU, low byte first on the line. */
export function modbusCrc(bytes: readonly number[]): [number, number] {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return [crc & 0xff, crc >> 8];
}
const withCrc = (b: readonly number[]): readonly number[] => [...b, ...modbusCrc(b)];
/** "Slave 1, read one register from 0" and "42". */
export const RS485_REQUEST = withCrc([0x01, 0x03, 0x00, 0x00, 0x00, 0x01]);
export const RS485_ANSWER = withCrc([0x01, 0x03, 0x02, 0x00, 0x2a]);

/** At least 3.5 characters, and 1.75 ms flat above 19 200 baud (2.5.1.1). */
export const modbusSilenceUs = (baud: number): number => (baud > 19200 ? 1750 : (3.5 * RS485_CHAR_BITS * 1e6) / baud);

export function rs485(setup: Rs485Setup): Rs485Result {
  const bitUs = 1e6 / setup.baud;
  const f = format(setup.baud);
  const levels = (bytes: readonly number[]) => bytes.flatMap((b) => frameLevels(b, f));
  const ask = levels(RS485_REQUEST);
  const reply = levels(RS485_ANSWER);
  const end = ask.length;
  const release = { write: 1, empty: end - RS485_CHAR_BITS, sent: end, delay: end + setup.delayUs / bitUs }[setup.release];
  const silenceUs = modbusSilenceUs(setup.baud);
  const start = end + silenceUs / bitUs;

  // An idle UART holds its output at 1, so a driver left on goes on driving a 1.
  const master = (t: number) => (t >= 0 && t < release ? (ask[Math.floor(t)] ?? 1) : null);
  const lineAt = (t: number, answering: boolean): Rs485Line => {
    const a = master(t);
    const b = answering && t >= start && t < start + reply.length ? (reply[Math.floor(t - start)] ?? 1) : null;
    if (a === null && b === null) return "floating";
    if (a !== null && b !== null && a !== b) return "fight";
    return (a ?? b) ? "one" : "zero";
  };
  // Worst cases, and always the same: a pair nobody drives reads as 0 unless it is biased, and in a
  // fight the driver that should not be there wins (left on by the master, it holds a 1).
  const seen = (l: Rs485Line, crossed: boolean): number => {
    const v = l === "one" || l === "fight" || (l === "floating" && setup.bias) ? 1 : 0;
    return crossed ? 1 - v : v;
  };
  const read = (bytes: readonly number[], from: number, answering: boolean, crossed: boolean): Rs485Char[] =>
    bytes.map((sent, i) => {
      const at = from + i * RS485_CHAR_BITS;
      const bits = Array.from({ length: RS485_CHAR_BITS }, (_, k) => seen(lineAt(at + k + 0.5, answering), crossed));
      const value = bits.slice(1, 9).reduce((v, b, k) => v | (b << k), 0);
      const framed = frameLevels(value, f).every((l, k) => l === bits[k]);
      return { from: at, sent, read: framed ? value : null, ok: framed && value === sent };
    });

  const request = read(RS485_REQUEST, 0, false, setup.swapped);
  const heard = request.every((c) => c.ok);
  let answer = heard ? read(RS485_ANSWER, start, true, false) : [];
  // A pair left floating reads as 0: the master takes it for a start bit, and is out of step when the answer comes.
  const ghost = heard && !setup.bias && start - release >= 1;
  if (ghost) answer = answer.map((c) => ({ ...c, read: null, ok: false }));

  const last = heard ? Math.max(start + reply.length, release) : Math.max(end, release);
  const edges = new Set<number>([0, release, last + 6]);
  for (let i = 0; i <= end; i++) edges.add(i);
  if (heard) for (let i = 0; i <= reply.length; i++) edges.add(start + i);
  const at = [...edges].sort((a, b) => a - b);
  const spans: Rs485Span[] = [];
  for (let i = 1; i < at.length; i++) {
    const from = at[i - 1] as number;
    const to = at[i] as number;
    const line = lineAt((from + to) / 2, heard);
    const prev = spans.at(-1);
    if (prev?.line === line) spans[spans.length - 1] = { ...prev, to };
    else spans.push({ from, to, line });
  }
  const fight = spans.filter((s) => s.line === "fight").reduce((n, s) => n + s.to - s.from, 0);
  const outcome: Rs485Outcome = setup.swapped ? "swapped" : !heard ? "request-cut" : fight > 0 ? "fight" : ghost ? "floating" : "ok";
  return { outcome, spans, masterDrives: [0, release], slaveDrives: heard ? [start, start + reply.length] : null, request, answer, fightUs: fight * bitUs, bitUs, silenceUs };
}
