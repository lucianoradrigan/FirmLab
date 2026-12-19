// Etapa 14.3: an SPI device as the Raspberry Pi's spidev sees it: one full-duplex transfer, the
// same number of bytes out as in. Pure: the Pi's fake spidev module calls it from Python.

export interface SpiDevice {
  /** Bytes clocked out (MOSI) during one chip-select; returns the bytes clocked in (MISO). */
  transfer(out: readonly number[]): number[];
}

/**
 * The MCP3008 10-bit ADC (Microchip DS21295; equation 4-1 and figure 6-1, numbers por
 * verificar): with 8-bit transfers the controller sends the start bit (0x01), then SGL/DIFF and
 * D2…D0 in the high nibble of the second byte; the reply carries B9…B8 in the low two bits of
 * the second byte and B7…B0 in the third. Code = 1024 × VIN / VREF, at most 1023.
 */
export class Mcp3008 implements SpiDevice {
  private readonly volts = new Float64Array(8);
  readonly vref: number;

  constructor(vref = 3.3) {
    this.vref = vref;
  }

  /** The voltage on a channel (0…7), in volts. */
  setVolts(channel: number, volts: number): void {
    if (channel >= 0 && channel < 8) this.volts[channel] = volts;
  }

  /** Etapa 27.4: the page's sliders, `ch0`…`ch7` in volts (protocol device-input). */
  input(values: Readonly<Record<string, number>>): void {
    for (let ch = 0; ch < 8; ch++) {
      const v = values[`ch${ch}`];
      if (typeof v === "number" && Number.isFinite(v)) this.setVolts(ch, Math.max(0, Math.min(this.vref, v)));
    }
  }

  code(channel: number): number {
    const v = this.volts[channel] ?? 0;
    return Math.max(0, Math.min(1023, Math.floor((1024 * v) / this.vref)));
  }

  transfer(out: readonly number[]): number[] {
    const reply = out.map(() => 0);
    if (out.length < 3 || ((out[0] ?? 0) & 0x01) === 0) return reply;
    const control = (out[1] ?? 0) >> 4;
    // SGL/DIFF = 1: single-ended, channel D2…D0. Differential pairs are not modelled.
    if ((control & 0x08) === 0) return reply;
    const value = this.code(control & 0x07);
    reply[1] = (value >> 8) & 0x03;
    reply[2] = value & 0xff;
    return reply;
  }
}
