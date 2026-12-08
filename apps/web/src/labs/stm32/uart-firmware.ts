// The logic of the handbook's ST-26 (lab_projects/09_expanded/ST-26/main.c): the UART receive
// interrupt pushes each byte into a 128-slot ring (one slot stays empty to tell full from empty),
// counting the bytes it must drop; uart_demo() pops and echoes them with a blocking transmit.
// Bytes arrive at the line rate; the echo takes as long as a byte on the line, plus whatever the
// main loop does per byte (the "slow consumer" the lab asks you to provoke).
import type { BehavioralFirmware, Step } from "@embedded-ia/sim-core/behavioral";

export const RING = 128;

export interface UartConfig {
  readonly baud: number;
  /** Extra work per echoed byte in the main loop, ms (0: just the blocking transmit). */
  readonly workMs: number;
}

export interface UartState {
  readonly ring: readonly number[];
  readonly head: number;
  readonly tail: number;
  /** lab_uart_dropped */
  readonly dropped: number;
  /** lab_uart_errors (the simulated port never fails, as on a clean bench). */
  readonly errors: number;
  readonly received: number;
  readonly echoed: number;
  /** Bytes on the wire towards the board, with when each one finishes arriving (ms). */
  readonly wire: readonly { readonly byte: number; readonly at: number }[];
  /** When the blocking transmit of the last echoed byte finishes. */
  readonly txFreeAt: number;
}

/** 8N1: a start bit, 8 data bits and a stop bit per byte. */
export const byteMs = (baud: number): number => (10 / baud) * 1000;

export const used = (s: UartState): number => (s.head - s.tail + RING) % RING;

/** Printable echo: ASCII as is, line endings kept, anything else as a middle dot. */
const show = (byte: number): string =>
  byte === 10 || byte === 13 || (byte >= 32 && byte < 127) ? String.fromCharCode(byte) : "·";

export function uartFirmware(config: UartConfig): BehavioralFirmware<UartState> {
  const lineMs = byteMs(config.baud);
  const txMs = lineMs + config.workMs;

  return {
    boot: () => ({
      state: {
        ring: Array.from({ length: RING }, () => 0),
        head: 0,
        tail: 0,
        dropped: 0,
        errors: 0,
        received: 0,
        echoed: 0,
        wire: [],
        txFreeAt: 0,
      },
    }),

    serialIn(state, text, at) {
      const bytes = [...new TextEncoder().encode(text)];
      let t = Math.max(at, state.wire[state.wire.length - 1]?.at ?? 0);
      const wire = [...state.wire];
      for (const byte of bytes) {
        t += lineMs;
        wire.push({ byte, at: t });
      }
      return { state: { ...state, wire } };
    },

    advance(state, from, to): Step<UartState> {
      const ring = [...state.ring];
      let { head, tail, dropped, received, echoed, txFreeAt } = state;
      let next = 0;
      const wire = state.wire;
      let out = "";
      let t = from;
      for (;;) {
        const arrival = wire[next]?.at ?? Number.POSITIVE_INFINITY;
        const consume = head !== tail ? Math.max(txFreeAt, t) : Number.POSITIVE_INFINITY;
        const when = Math.min(arrival, consume);
        if (when > to) break;
        t = when;
        if (arrival <= consume) {
          // HAL_UART_RxCpltCallback: the ISR is the only producer.
          const byte = wire[next++]?.byte ?? 0;
          received++;
          const after = (head + 1) % RING;
          if (after === tail) dropped++;
          else {
            ring[head] = byte;
            head = after;
          }
        } else {
          // uart_demo(): the only consumer, echoing with a blocking transmit.
          const byte = ring[tail] ?? 0;
          tail = (tail + 1) % RING;
          echoed++;
          out += show(byte);
          txFreeAt = t + txMs;
        }
      }
      return {
        state: { ...state, ring, head, tail, dropped, received, echoed, txFreeAt, wire: wire.slice(next) },
        serial: out ? [[out, "plain"]] : [],
      };
    },

    pins: () => ({}),
  };
}
