import { RegisterDevice } from "./i2c.ts";

// Línea P, P5: the BQ76920, that measures and protects 3 to 5 cells in series (TI SLUSBK2I, section 8.5,
// the version without CRC). A cell's volts are its 14-bit count times the chip's own gain (365 µV +
// ADCGAIN) plus its own offset in mV, both read from the chip. It opens the charge or the discharge
// transistor by itself past a cell's limits. With three cells, they go at VC1, VC2 and VC5.

/** The cells' inputs in use with three cells: their CELLBAL1 bits and their registers. */
export const THREE_CELLS = [{ bit: 0, reg: 0x0c }, { bit: 1, reg: 0x0e }, { bit: 4, reg: 0x14 }] as const;

export class Bq76920 extends RegisterDevice {
  static readonly STATUS = 0x00;
  static readonly CELLBAL1 = 0x01;
  static readonly CTRL1 = 0x04;
  static readonly CTRL2 = 0x05;
  static readonly PROTECT3 = 0x08;
  static readonly OV_TRIP = 0x09;
  static readonly UV_TRIP = 0x0a;
  /** This chip's own calibration, as another would have another one. */
  readonly gainUv = 378;
  readonly offsetMv = 44;
  private over = 0;
  private under = 0;

  constructor() {
    super(0x08);
    const code = 378 - 365;
    this.poke(0x50, ((code >> 3) & 3) << 2);
    this.poke(0x59, (code & 7) << 5);
    this.poke(0x51, 44);
    this.poke(Bq76920.OV_TRIP, 0xac);
    this.poke(Bq76920.UV_TRIP, 0x97);
  }
  private count(volts: number): number {
    return Math.max(0, Math.min(0x3fff, Math.round((volts * 1000 - this.offsetMv) / (this.gainUv / 1000))));
  }
  private voltsAt(count: number): number {
    return (count * this.gainUv) / 1e6 + this.offsetMv / 1000;
  }
  /** Where it cuts, as OV_TRIP and UV_TRIP say (tables 8-12 and 8-13). */
  get overV(): number {
    return this.voltsAt(0x2008 | (this.stored(Bq76920.OV_TRIP) << 4));
  }
  get underV(): number {
    return this.voltsAt(0x1000 | (this.stored(Bq76920.UV_TRIP) << 4));
  }
  get measuring(): boolean {
    return (this.stored(Bq76920.CTRL1) & 0x10) !== 0;
  }
  get chargeOn(): boolean {
    return (this.stored(Bq76920.CTRL2) & 1) !== 0;
  }
  get dischargeOn(): boolean {
    return (this.stored(Bq76920.CTRL2) & 2) !== 0;
  }
  balancing(cell: number): boolean {
    const at = THREE_CELLS[cell];
    return at !== undefined && ((this.stored(Bq76920.CELLBAL1) >> at.bit) & 1) === 1;
  }

  /** `dt` seconds with these volts in its three cells. */
  step(volts: readonly number[], dt: number): void {
    if (!this.measuring) return;
    THREE_CELLS.forEach((c, i) => this.pokeCount(c.reg, this.count(volts[i] ?? 0)));
    this.pokeCount(0x2a, Math.round((volts.reduce((a, v) => a + v, 0) * 1e6 - 3 * this.offsetMv * 1000) / (4 * this.gainUv)));
    const wait = this.stored(Bq76920.PROTECT3);
    this.over = Math.max(...volts) > this.overV ? this.over + dt : 0;
    this.under = Math.min(...volts) < this.underV ? this.under + dt : 0;
    if (this.over > [1, 2, 4, 8][(wait >> 4) & 3]!) this.trip(0x04, 0x01);
    if (this.under > [1, 4, 8, 16][wait >> 6]!) this.trip(0x08, 0x02);
  }
  private pokeCount(reg: number, count: number): void {
    this.poke(reg, count >> 8);
    this.poke(reg + 1, count & 0xff);
  }
  private trip(flag: number, transistor: number): void {
    this.poke(Bq76920.STATUS, this.stored(Bq76920.STATUS) | flag);
    this.poke(Bq76920.CTRL2, this.stored(Bq76920.CTRL2) & ~transistor);
  }

  private before = 0;
  override write(byte: number): void {
    this.before = this.stored(Bq76920.STATUS);
    super.write(byte);
  }
  protected override onWrite(reg: number, value: number): void {
    // A 1 clears its flag; a 0 leaves it as it was.
    if (reg === Bq76920.STATUS) this.poke(reg, this.before & ~value);
    else if (reg === Bq76920.CELLBAL1) this.poke(reg, value & 0x1f);
    else if (reg === Bq76920.CTRL2 && this.stored(Bq76920.STATUS) & 0x0c) {
      // A transistor does not close while its fault is not cleared.
      const st = this.stored(Bq76920.STATUS);
      this.poke(reg, value & ~(st & 0x04 ? 1 : 0) & ~(st & 0x08 ? 2 : 0));
    }
  }
}
