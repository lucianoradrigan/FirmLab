// Línea T, T3.5: two running boards joined by their TX and RX. The engines do not share a clock: a
// byte crosses when the page hears of it, and the receiver takes it at its own simulated speed, one
// after another. So the bytes and their order are right, and the errors of two speeds too; when each
// arrives, to the microsecond, is not. The skew between both clocks is measured, not hidden.
import { byteUs, transmit, type UartEnd, type UartError, type UartFormat } from "./uart-line.ts";

export type UartSide = "a" | "b";
export interface UartLinkBoard {
  /** How the program left its port; null while it has not opened it, or its engine is stopped. */
  format(): UartFormat | null;
  /** Its simulated time, in ms. */
  now(): number;
  receive(bytes: readonly number[]): void;
  readonly oversampling: 8 | 16;
}
export interface UartWay {
  readonly sent: number;
  readonly received: number;
  /** Bytes that came with an error in their frame, by kind. */
  readonly errors: Readonly<Record<UartError, number>>;
  /** Sent while the other end was not listening, or its queue was full. */
  readonly lost: number;
}
export interface UartLinkState {
  /** From a to b, and from b to a. */
  readonly a: UartWay;
  readonly b: UartWay;
  /** How much a's clock got ahead of b's since both were running, in ms; null until then. */
  readonly skewMs: number | null;
}

/** The bytes on their way to one side: more than this, and the rest is lost. */
export const LINK_QUEUE = 4096;

const NONE: UartWay = { sent: 0, received: 0, errors: { framing: 0, parity: 0, overrun: 0, break: 0 }, lost: 0 };

export class UartLink {
  private readonly boards: Partial<Record<UartSide, UartLinkBoard>> = {};
  private readonly ways: Record<UartSide, UartWay> = { a: NONE, b: NONE };
  /** Until when each side is busy receiving, in its own time. */
  private readonly busyUntil: Record<UartSide, number> = { a: 0, b: 0 };
  private zero: Record<UartSide, number> | null = null;

  /** A board starts (or stops, with null): its clock starts again, and so does the skew. */
  attach(side: UartSide, board: UartLinkBoard | null): void {
    if (board) this.boards[side] = board;
    else delete this.boards[side];
    this.busyUntil[side] = 0;
    this.zero = null;
    if (board) this.ways[side] = NONE;
  }

  send(from: UartSide, bytes: readonly number[]): void {
    const to: UartSide = from === "a" ? "b" : "a";
    const way = this.ways[from];
    const tx = this.boards[from];
    const rx = this.boards[to];
    const txFormat = tx?.format() ?? null;
    const rxFormat = rx?.format() ?? null;
    const sent = way.sent + bytes.length;
    if (!tx || !rx || !txFormat || !rxFormat) {
      this.ways[from] = { ...way, sent, lost: way.lost + bytes.length };
      return;
    }
    this.skew();
    const end = (format: UartFormat, oversampling: 8 | 16): UartEnd => ({ format, oversampling, fifo: LINK_QUEUE });
    const got = transmit(Uint8Array.from(bytes), end(txFormat, tx.oversampling), end(rxFormat, rx.oversampling), { startUs: 0 });
    const each = byteUs({ format: rxFormat }) / 1000;
    const now = rx.now();
    const start = Math.max(now, this.busyUntil[to]);
    const room = Math.max(0, LINK_QUEUE - Math.ceil((start - now) / each));
    const taken = got.slice(0, room);
    this.busyUntil[to] = start + taken.length * each;
    const errors = { ...way.errors };
    for (const b of taken) for (const e of b.errors) errors[e]++;
    this.ways[from] = { sent, received: way.received + taken.length, errors, lost: way.lost + got.length - taken.length };
    if (taken.length) rx.receive(taken.map((b) => b.value));
  }

  private skew(): number | null {
    const { a, b } = this.boards;
    if (!a || !b) return null;
    const now = { a: a.now(), b: b.now() };
    this.zero ??= now;
    return now.a - this.zero.a - (now.b - this.zero.b);
  }

  state(): UartLinkState {
    return { a: this.ways.a, b: this.ways.b, skewMs: this.skew() };
  }
}
