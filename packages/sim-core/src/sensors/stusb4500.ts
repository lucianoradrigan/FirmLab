import { RegisterDevice } from "./i2c.ts";

// Línea P, P5: the STUSB4500, a USB-C chip that asks a PD charger for up to three power profiles (ST
// DS12499; the registers by address, from ST's own register list). Profile 3 is tried first; a profile
// goes with an offer of the same volts and enough amps, and with none left it stays at 5 V. The
// profiles written over I²C last until the cable goes: the chip's memory is not modelled.

export interface PdOffer {
  readonly volts: number;
  readonly amps: number;
}
/** What it asks for as it leaves the factory (table 18, p. 22): 5 V 1.5 A, 15 V 1.5 A and 20 V 1 A. */
export const FACTORY_PROFILES: readonly PdOffer[] = [{ volts: 5, amps: 1.5 }, { volts: 15, amps: 1.5 }, { volts: 20, amps: 1 }];

/** A fixed supply's word: volts in steps of 50 mV from bit 10, amps in steps of 10 mA. */
export const pdoWord = (o: PdOffer): number => (Math.round(o.volts / 0.05) << 10) | Math.round(o.amps / 0.01);
export const pdoOf = (w: number): PdOffer => ({ volts: ((w >>> 10) & 0x3ff) * 0.05, amps: (w & 0x3ff) * 0.01 });

export class Stusb4500 extends RegisterDevice {
  static readonly COMMAND = 0x1a;
  static readonly TX_HEADER = 0x51;
  static readonly COUNT = 0x70;
  static readonly PDO1 = 0x85;
  static readonly RDO = 0x91;
  private offers: readonly PdOffer[] = [];
  /** Which profile is in use (0: none) and what the charger gives. */
  profile = 0;
  given: PdOffer | null = null;

  constructor(address = 0x28) {
    super(address);
    this.poke(Stusb4500.COUNT, 3);
    FACTORY_PROFILES.forEach((p, i) => this.word(Stusb4500.PDO1 + 4 * i, pdoWord(p)));
  }
  private word(reg: number, value: number): void {
    for (let i = 0; i < 4; i++) this.poke(reg + i, (value >>> (8 * i)) & 0xff);
  }
  private profileAt(i: number): PdOffer {
    return pdoOf([0, 1, 2, 3].reduce((v, k) => v | (this.stored(Stusb4500.PDO1 + 4 * i + k) << (8 * k)), 0));
  }

  /** The charger at the other end: what it offers; an old one gives 5 V without talking; none, nothing. */
  plug(offers: readonly PdOffer[]): void {
    this.offers = offers;
    this.negotiate();
  }
  private negotiate(): void {
    this.profile = 0;
    this.given = this.offers[0] ?? null;
    this.word(Stusb4500.RDO, 0);
    if (this.offers.length < 2) return; // no PD: only the cable's 5 V
    for (let i = Math.max(1, Math.min(3, this.stored(Stusb4500.COUNT) & 7)) - 1; i >= 0; i--) {
      const want = this.profileAt(i);
      const at = this.offers.findIndex((o) => Math.abs(o.volts - want.volts) < 0.025 && o.amps >= want.amps - 1e-6);
      const found = this.offers[at];
      if (!found && i > 0) continue;
      this.profile = i + 1;
      this.given = found ?? this.offers[0]!;
      const amps = Math.min(want.amps, this.given.amps);
      // which offer it takes, then the amps it uses and the most it may use
      this.word(Stusb4500.RDO, ((Math.max(0, at) + 1) << 28) | (Math.round(amps / 0.01) << 10) | Math.round(this.given.amps / 0.01));
      return;
    }
  }
  protected override onWrite(reg: number, value: number): void {
    // "send this message": a soft reset makes both ends negotiate again
    if (reg === Stusb4500.COMMAND && value === 0x26 && this.stored(Stusb4500.TX_HEADER) === 0x0d) this.negotiate();
  }
}
