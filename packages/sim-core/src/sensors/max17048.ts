import { RegisterDevice } from "./i2c.ts";

// Línea P, P5: the MAX17048, a fuel gauge for one cell (Analog Devices, tables 1 and 2). Its registers
// are 16-bit words, the high byte first. It works out the charge from the cell's voltage with a model
// of its own; here the page gives it the true charge, so its error is not modelled.

const WORDS: Readonly<Record<number, number>> = { 0x06: 0x0000, 0x08: 0x0012, 0x0a: 0x8030, 0x0c: 0x971c, 0x14: 0x00ff, 0x18: 0x9600, 0x1a: 0x0100, 0xfe: 0xffff };
const bytes = (words: Readonly<Record<number, number>>): Record<number, number> => Object.fromEntries(Object.entries(words).flatMap(([reg, v]) => [[Number(reg), v >> 8], [Number(reg) + 1, v & 0xff]]));
const WRITABLE: ReadonlySet<number> = new Set([0x06, 0x0a, 0x0c, 0x14, 0x18, 0x1a, 0xfe]);

export class Max17048 extends RegisterDevice {
  static readonly VCELL = 0x02;
  static readonly SOC = 0x04;
  static readonly CONFIG = 0x0c;
  static readonly CRATE = 0x16;
  static readonly STATUS = 0x1a;
  static readonly CMD = 0xfe;
  static readonly LSB_V = 78.125e-6;
  static readonly LSB_RATE = 0.208;
  private volts = 0;
  private percent = 100;

  constructor() {
    super(0x36, bytes(WORDS));
  }

  private word(reg: number): number {
    return (this.stored(reg) << 8) | this.stored(reg + 1);
  }
  private put(reg: number, value: number): void {
    this.poke(reg, value >> 8);
    this.poke(reg + 1, value & 0xff);
  }

  /** The cell: volts at its terminals, its charge in % and how fast it changes, % per hour. */
  setCell(volts: number, percent: number, perHour: number): void {
    const before = this.percent;
    this.volts = volts;
    this.percent = Math.max(0, Math.min(100, percent));
    this.put(Max17048.VCELL, Math.max(0, Math.min(0xffff, Math.round(volts / Max17048.LSB_V))));
    this.put(Max17048.SOC, Math.round(this.percent * 256));
    this.poke16(Max17048.CRATE, perHour / Max17048.LSB_RATE);
    // The alerts, each with its bit in STATUS; the low charge only as it falls past its threshold.
    const limits = this.word(0x14);
    let why = 0;
    if (before > this.empty && this.percent <= this.empty) why |= 0x1000;
    if (volts > (limits & 0xff) * 0.02) why |= 0x0200;
    if (volts < (limits >> 8) * 0.02) why |= 0x0400;
    if (why) {
      this.put(Max17048.STATUS, this.word(Max17048.STATUS) | why);
      this.put(Max17048.CONFIG, this.word(Max17048.CONFIG) | 0x20);
    }
  }
  /** The charge that raises the alert: 32 − ATHD, in %. */
  get empty(): number {
    return 32 - (this.stored(Max17048.CONFIG + 1) & 0x1f);
  }
  /** Whether it holds its ALRT pin low. */
  get alert(): boolean {
    return (this.stored(Max17048.CONFIG + 1) & 0x20) !== 0;
  }

  // The figures are read only: what the program writes there is lost.
  protected override onWrite(reg: number): void {
    const even = reg & 0xfe;
    if (!WRITABLE.has(even)) {
      if (even === Max17048.VCELL || even === Max17048.SOC || even === Max17048.CRATE) this.setCell(this.volts, this.percent, 0);
      else if (even === 0x08) this.put(0x08, WORDS[0x08]!);
    } else if (even === Max17048.CMD && reg & 1) {
      if (this.word(Max17048.CMD) === 0x5400) for (const [r, v] of Object.entries(WORDS)) this.put(Number(r), v);
      this.put(Max17048.CMD, 0xffff);
    }
  }
}
