// Línea P, P3: an RFM95W's LoRa modem as a program sees it, by its registers (HopeRF RFM95/96/97/98(W) V1.0,
// 4.1.2 and 6.4), with one more node in the air that sends a packet every so often. A packet arrives only
// when this radio is listening, on the same frequency (within a quarter of the bandwidth) and with the
// same spreading factor and bandwidth, and if the signal over the noise is enough for that factor (section
// 4.1.1.2). Not modelled: FSK, CAD, hopping, the coding rate's corrections, the implicit header.
import { loraAirtimeUs, type LoraBandwidth, type SpreadingFactor } from "../rf/lora.ts";
import type { SpiBusDevice } from "./bus-device.ts";

export const RFM = { FIFO: 0x00, MODE: 0x01, FRF: 0x06, PTR: 0x0d, TX_BASE: 0x0e, RX_BASE: 0x0f, CURRENT: 0x10, IRQ: 0x12, BYTES: 0x13, SNR: 0x19, RSSI: 0x1a, CONFIG1: 0x1d, CONFIG2: 0x1e, LENGTH: 0x22, SYNC: 0x39, VERSION: 0x42 } as const;
export const RX_DONE = 0x40;
export const TX_DONE = 0x08;
export const CRC_ERROR = 0x20;
/** 4.1.1.2, page 24: the least signal over noise each spreading factor needs, in dB. */
export const snrNeeded = (sf: number): number => -7.5 - 2.5 * (sf - 7);
/** Thermal noise in the bandwidth, plus some 6 dB of the receiver's own. */
export const noiseDbm = (bandwidthHz: number): number => -174 + 10 * Math.log10(bandwidthHz) + 6;

export class Rfm95 implements SpiBusDevice {
  private readonly regs = new Uint8Array(0x80);
  private readonly fifo = new Uint8Array(256);
  private readonly later: (us: number, fn: () => void) => void;
  private address = -1;
  /** Packets that were in the air and this radio did not get, and why the last one. */
  missed = 0;
  why: "" | "asleep" | "frequency" | "factor" | "noise" = "";
  received = 0;
  sent = 0;

  constructor(later: (us: number, fn: () => void) => void) {
    this.later = later;
    this.reset();
  }
  reset(): void {
    this.regs.fill(0);
    this.regs.set([0x09], RFM.MODE); // FSK, standby
    this.regs.set([0x6c, 0x80, 0x00, 0x4f], RFM.FRF);
    this.regs[RFM.TX_BASE] = 0x80;
    this.regs.set([0x72, 0x70], RFM.CONFIG1);
    this.regs[RFM.LENGTH] = 1;
    this.regs[RFM.SYNC] = 0x12;
    this.regs[RFM.VERSION] = 0x11; // page 99
  }
  get lora(): boolean {
    return (this.regs[RFM.MODE]! & 0x80) !== 0;
  }
  get mode(): number {
    return this.regs[RFM.MODE]! & 7;
  }
  get hz(): number {
    return (((this.regs[RFM.FRF]! << 16) | (this.regs[RFM.FRF + 1]! << 8) | this.regs[RFM.FRF + 2]!) * 32e6) / 2 ** 19;
  }
  get sf(): number {
    return this.regs[RFM.CONFIG2]! >> 4;
  }
  get bandwidth(): number {
    return { 7: 125_000, 8: 250_000, 9: 500_000 }[this.regs[RFM.CONFIG1]! >> 4] ?? 0;
  }

  select(): void {
    this.address = -1;
  }
  deselect(): void {
    this.address = -1;
  }
  exchange(out: readonly number[]): number[] {
    return out.map((b) => {
      if (this.address < 0) {
        this.address = b;
        return 0;
      }
      const reg = this.address & 0x7f;
      const back = this.address & 0x80 ? this.write(reg, b) : this.read(reg);
      if (reg !== RFM.FIFO) this.address = (this.address & 0x80) | ((reg + 1) & 0x7f);
      return back;
    });
  }
  private read(reg: number): number {
    if (reg !== RFM.FIFO) return this.regs[reg]!;
    if (this.mode === 0) return 0;
    const at = this.regs[RFM.PTR]!;
    this.regs[RFM.PTR] = at + 1;
    return this.fifo[at]!;
  }
  private write(reg: number, v: number): number {
    const before = this.regs[reg]!;
    if (reg === RFM.FIFO) {
      if (this.mode !== 0) {
        this.fifo[this.regs[RFM.PTR]!] = v;
        this.regs[RFM.PTR]!++;
      }
    } else if (reg === RFM.IRQ) this.regs[reg] = before & ~v;
    else if (reg === RFM.MODE) this.setMode(v);
    else if (reg !== RFM.VERSION && reg !== RFM.CURRENT && reg !== RFM.BYTES) this.regs[reg] = v;
    return before;
  }
  private setMode(v: number): void {
    // LongRangeMode only changes while asleep
    const long = this.mode === 0 ? v & 0x80 : this.regs[RFM.MODE]! & 0x80;
    this.regs[RFM.MODE] = long | (v & 0x7f);
    if (this.mode === 0) this.fifo.fill(0);
    if (this.mode === 3 && this.lora) {
      const [sf, bandwidth] = [this.sf, this.bandwidth];
      if (sf < 7 || sf > 12 || !bandwidth) return;
      const air = loraAirtimeUs({ sf: sf as SpreadingFactor, bandwidthHz: bandwidth as LoraBandwidth, cr: 5 }, this.regs[RFM.LENGTH]!);
      this.later(air, () => {
        if (this.mode !== 3) return;
        this.sent++;
        this.regs[RFM.IRQ]! |= TX_DONE;
        this.regs[RFM.MODE] = (this.regs[RFM.MODE]! & 0xf8) | 1; // back to standby by itself
      });
    }
  }
  /** A packet that ended now on `hz`, with that factor over 125 kHz, `snr` dB over the noise. */
  hear(bytes: readonly number[], hz: number, sf: number, snr: number): boolean {
    this.why = !this.lora || (this.mode !== 5 && this.mode !== 6) ? "asleep" : Math.abs(hz - this.hz) > this.bandwidth / 4 ? "frequency" : sf !== this.sf || this.bandwidth !== 125_000 ? "factor" : snr < snrNeeded(sf) ? "noise" : "";
    if (this.why) {
      this.missed++;
      return false;
    }
    const from = this.regs[RFM.RX_BASE]!;
    bytes.forEach((b, i) => (this.fifo[(from + i) & 0xff] = b));
    this.regs[RFM.CURRENT] = from;
    this.regs[RFM.BYTES] = bytes.length;
    this.regs[RFM.SNR] = Math.round(snr * 4) & 0xff;
    this.regs[RFM.RSSI] = Math.max(0, Math.min(255, Math.round(noiseDbm(125_000) + snr) + 137));
    this.regs[RFM.IRQ]! |= RX_DONE | 0x10;
    this.received++;
    if (this.mode === 6) this.regs[RFM.MODE] = (this.regs[RFM.MODE]! & 0xf8) | 1;
    return true;
  }
}
