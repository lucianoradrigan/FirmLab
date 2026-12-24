import { RegisterDevice } from "./i2c.ts";

// Línea T, T2d.4: the PCA9685, 16 PWM outputs of 12 bits over I²C (NXP PCA9685 data sheet, section 7.3).
// MODE1 0x00 (reset 0x11: asleep), each output's ON and OFF counts from 0x06, ALL_LED at 0xFA and
// PRE_SCALE at 0xFE (reset 0x1E), that is only written while asleep. Its 25 MHz clock makes
// f = 25 MHz / (4096 × (prescale + 1)). Registers move on by themselves only with AI set.

export const PCA9685_CLOCK = 25_000_000;
/** Equation 1 of the data sheet; the least it takes is 3. */
export const prescaleFor = (hz: number): number => Math.max(3, Math.min(255, Math.round(PCA9685_CLOCK / (4096 * hz)) - 1));
export const pwmHz = (prescale: number): number => PCA9685_CLOCK / (4096 * (prescale + 1));

export class Pca9685 extends RegisterDevice {
  static readonly MODE1 = 0x00;
  static readonly LED0 = 0x06;
  static readonly ALL = 0xfa;
  static readonly PRE_SCALE = 0xfe;
  static readonly SLEEP = 0x10;
  static readonly AUTO = 0x20;
  /** Writes to PRE_SCALE while awake, that the chip ignores. */
  refused = 0;
  private prescale = 0x1e;

  constructor(address = 0x40) {
    super(address, { 0x00: 0x11, 0x01: 0x04, 0xfe: 0x1e });
    // every output starts fully off (LEDn_OFF_H bit 4)
    for (let c = 0; c < 16; c++) this.poke(Pca9685.LED0 + c * 4 + 3, 0x10);
  }
  protected override nextPointer(reg: number): number {
    return this.stored(Pca9685.MODE1) & Pca9685.AUTO ? (reg + 1) & 0xff : reg;
  }
  protected override onWrite(reg: number, value: number): void {
    if (reg === Pca9685.PRE_SCALE) {
      if (this.asleep) this.prescale = Math.max(3, value);
      else this.refused++;
      this.poke(reg, this.prescale);
    } else if (reg >= Pca9685.ALL && reg < Pca9685.ALL + 4) for (let c = 0; c < 16; c++) this.poke(Pca9685.LED0 + c * 4 + (reg - Pca9685.ALL), value);
  }
  get asleep(): boolean {
    return (this.stored(Pca9685.MODE1) & Pca9685.SLEEP) !== 0;
  }
  get hz(): number {
    return pwmHz(this.prescale);
  }
  get scale(): number {
    return this.prescale;
  }
  /** An output's time high in each period, µs; null while there is no signal (asleep, or fully off). */
  pulseUs(channel: number): number | null {
    const at = Pca9685.LED0 + channel * 4;
    const [onL, onH, offL, offH] = [0, 1, 2, 3].map((i) => this.stored(at + i)) as [number, number, number, number];
    if (this.asleep || offH & 0x10) return null;
    const period = 1e6 / this.hz;
    if (onH & 0x10) return period;
    const counts = (((offH & 0x0f) << 8) + offL - (((onH & 0x0f) << 8) + onL) + 4096) % 4096;
    return counts === 0 ? null : (counts / 4096) * period;
  }
}
