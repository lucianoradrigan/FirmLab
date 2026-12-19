// Etapa 27.4: an SPI device as an emulated controller sees it. The firmware may send one frame in
// many transactions while its chip-select stays low (Arduino's SPI.transfer byte by byte, a
// display's 64-byte chunks), so the device hears the selection edges and the bytes as they come.
// Pure: the device server (devices/host.ts) calls it with the levels of the board's GPIO.

import type { SpiDevice } from "../sensors/spi.ts";

/** The other lines of an SPI part the firmware drives as GPIO: D/C of a display, now. */
export interface SpiLines {
  /** D/C: 0 command, 1 data; null when the part has none. */
  readonly dc: number | null;
}

export interface SpiBusDevice {
  /** The chip-select went active (low). */
  select(): void;
  /** The chip-select went inactive (high): the frame is over. */
  deselect(): void;
  /** Bytes clocked while selected (MOSI); returns what came back (MISO), as many. */
  exchange(out: readonly number[], lines: SpiLines): number[];
  /** The page's controls (sliders, a card on the reader), as the protocol's device-input. */
  input?(values: Readonly<Record<string, number>>): void;
  /** An output line the part drives (the RC522's IRQ), at the emulator's time now: 0, 1. */
  irq?(): number;
  /**
   * No MISO line (the ST7789 module): what it answers is the idle line, so the emulator may send
   * its transfers without waiting (DEV_OP.spiPost).
   */
  readonly writeOnly?: boolean;
}

/**
 * A device that answers a whole chip-select frame at once (the Pi's spidev model, such as the
 * MCP3008) as a streaming one: the reply to each byte is the frame's reply so far, with the bytes
 * still to come taken as zero up to `frameBytes` (the MCP3008's 3: the answer to the second byte
 * already depends on its channel bits). The frames of these parts are a few bytes long.
 */
export function framed(device: SpiDevice & { input?(values: Readonly<Record<string, number>>): void }, frameBytes = 3): SpiBusDevice {
  let sent: number[] = [];
  return {
    select: () => {
      sent = [];
    },
    deselect: () => {
      sent = [];
    },
    exchange(out) {
      const from = sent.length;
      sent = [...sent, ...out];
      const padded = sent.length >= frameBytes ? sent : [...sent, ...new Array<number>(frameBytes - sent.length).fill(0)];
      return device.transfer(padded).slice(from, sent.length);
    },
    ...(device.input ? { input: (values: Readonly<Record<string, number>>) => device.input?.(values) } : {}),
  };
}
