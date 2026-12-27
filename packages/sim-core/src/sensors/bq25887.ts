import { JEITA, tsPercent } from "../power/charger.ts";
import { type CellSpec, type CellState, INR18650P28A, stepCell } from "../power/cells.ts";
import { type PackState, packStep, startPack } from "../power/packs.ts";
import { RegisterDevice } from "./i2c.ts";

// Línea P, P5: the BQ25887, a charger for two cells in series from 5 V, that balances them (TI SLUSD89B,
// section 8.5), with its two cells. The registers a charge uses: volts per cell (REG00), current
// (REG01), input limit (REG03), ends (REG04), watchdog and timers (REG05), enable (REG06), temperature (REG08), status (REG0B–REG0D), its
// measurements (REG15 on, REG17–REG27) and balancing (REG28–REG2B). It balances above 3.7 V, from
// VDIFF_START apart down to VDIFF_END. The pauses it makes to measure are not modelled.

const RESET: Readonly<Record<number, number>> = { 0x00: 0xa0, 0x01: 0x5e, 0x02: 0x84, 0x03: 0x39, 0x04: 0x22, 0x05: 0x9d, 0x06: 0x7d, 0x07: 0x00, 0x08: 0x0d, 0x15: 0x30, 0x25: 0x28, 0x28: 0x2a, 0x29: 0xf4, 0x2a: 0xc0 };
const WATCHED = [0x00, 0x01, 0x04, 0x05, 0x06, 0x08] as const;
/** REG08 (table 16, p. 41): the share of the current from 0 to 10 °C and from 45 to 60 °C, and the volts of a cell when warm (0: it stops; null: no change). */
const COOL = [0, 0.2, 0.4, 1] as const;
const WARM = [0.4, 1] as const;
const WARM_V = [0, 4, 4.15, null] as const;
const WATCHDOG_S = [Number.POSITIVE_INFINITY, 40, 80, 160] as const;
/** The resistor between CBSET and the middle, plus its transistor, for 400 mA at 4.2 V (p. 20). */
export const BALANCE_OHMS = 10.5;

export class Bq25887 extends RegisterDevice {
  private pack: PackState;
  private readonly cell: CellSpec;
  private hostS: number | null = null;
  private expired = false;
  cellVolts: readonly [top: number, bottom: number] = [0, 0];
  amps = 0;
  on = false;

  constructor(soc: readonly [top: number, bottom: number] = [0.5, 0.4], cell: CellSpec = INR18650P28A) {
    super(0x6b, RESET);
    this.cell = cell;
    this.pack = startPack(soc.map((s) => ({ soc: s, tempC: 25 })));
  }
  setCells(cells: readonly [CellState, CellState]): void {
    this.pack = startPack(cells);
  }
  get state(): PackState {
    return this.pack;
  }
  get settings(): { fastA: number; termA: number; fullV: number; enabled: boolean; startV: number; endV: number; auto: boolean } {
    const r = (reg: number) => this.stored(reg);
    const startV = 0.04 + (r(0x29) & 0x0f) * 0.01;
    return {
      fastA: Math.max(0.1, Math.min(2.2, (r(0x01) & 0x3f) * 0.05)),
      termA: 0.05 + (r(0x04) & 0x0f) * 0.05,
      fullV: 3.4 + r(0x00) * 0.005,
      enabled: (r(0x06) & 0x08) !== 0,
      startV,
      endV: Math.max(0.01, startV - (0.03 + (r(0x28) >> 5) * 0.01)),
      auto: (r(0x2a) & 0x40) !== 0,
    };
  }

  /** Whether it is taking charge off the fuller cell now. */
  draining: readonly [top: boolean, bottom: boolean] = [false, false];

  /** `dt` seconds of the program's time, in which the cells live `fast` times more. */
  step(dt: number, supply: { readonly volts: number; readonly amps: number } | null, ambientC: number, fast = 1): void {
    if (this.hostS !== null) {
      this.hostS += dt;
      if (this.hostS > WATCHDOG_S[(this.stored(0x05) >> 4) & 3]!) {
        for (const reg of WATCHED) this.poke(reg, RESET[reg]!);
        this.hostS = null;
        this.expired = true;
      }
    }
    const s = this.settings;
    const good = supply !== null && supply.volts >= 3.9 && supply.volts <= 6.2;
    // Full, and then used: it starts again 0.1 V below (its reset value, p. 8).
    if (this.pack.done && Math.min(...this.cellVolts) < s.fullV - 0.1) this.pack = startPack(this.pack.cells);
    const tempC = Math.max(...this.pack.cells.map((c) => c.tempC));
    const coldest = Math.min(...this.pack.cells.map((c) => c.tempC));
    const window = this.stored(0x08);
    const cool = coldest < JEITA.cool! ? COOL[window & 3]! : 1;
    const warm = tempC > JEITA.warm!;
    const warmV = warm ? WARM_V[(window >> 3) & 3]! : null;
    const cold = coldest < JEITA.min || cool === 0;
    const hot = tempC > JEITA.max || warmV === 0;
    this.on = good && s.enabled && !cold && !hot && !(this.stored(0x01) & 0x80);
    // A boost: what it can take from the input, less its losses (93.4 %), at the pack's voltage.
    const most = supply ? (supply.volts * Math.min(supply.amps, 0.5 + (this.stored(0x03) & 0x1f) * 0.1) * 0.934) / Math.max(5, this.cellVolts[0] + this.cellVolts[1]) : 0;
    const fastA = Math.min(s.fastA * cool * (warm ? WARM[(window >> 2) & 1]! : 1), most);
    const fullV = warmV ? Math.min(s.fullV, warmV) : s.fullV;
    const manual = this.stored(0x2b);
    let left = dt * fast;
    let bleeding: readonly boolean[] = [false, false];
    while (left > 1e-9) {
      const h = Math.min(5, left);
      left -= h;
      if (this.on) {
        const n = packStep({ specs: [this.cell, this.cell], fastA, termA: s.termA, watch: "cells", fullV, balance: s.auto ? { ohms: BALANCE_OHMS, fromV: 3.7, deltaV: s.startV, endV: s.endV } : null, ambientC }, this.pack, h);
        this.pack = n.state;
        this.amps = n.amps;
        this.cellVolts = [n.volts[0]!, n.volts[1]!];
        bleeding = n.state.bleeding;
      } else {
        // Without charging, only what the program drains by hand.
        const cells = this.pack.cells.map((c, i) => stepCell(this.cell, c, !s.auto && manual & (i === 0 ? 0x80 : 0x40) ? -0.4 : 0, h, ambientC));
        this.pack = { ...startPack(cells.map((c) => c.cell)) };
        this.amps = 0;
        this.cellVolts = [cells[0]!.volts, cells[1]!.volts];
      }
    }
    this.draining = [bleeding[0] ?? false, bleeding[1] ?? false];
    this.report(good, tempC, coldest, bleeding, s);
  }

  private word(reg: number, value: number): void {
    this.poke(reg, (value >> 8) & 0xff);
    this.poke(reg + 1, value & 0xff);
  }
  private report(good: boolean, warmest: number, coldest: number, bleeding: readonly boolean[], s: { fastA: number }): void {
    const low = Math.min(...this.cellVolts);
    const stage = !this.on ? 0 : this.pack.done ? 6 : low < 2.2 ? 1 : low < 3 ? 2 : this.amps < s.fastA - 0.01 && Math.max(...this.cellVolts) > 4 ? 4 : 3;
    this.poke(0x0b, (this.expired ? 0x08 : 0) | stage);
    this.poke(0x0c, good ? 0xb0 : 0);
    this.poke(0x0d, coldest < 0 ? 5 : warmest > 60 ? 6 : warmest > 45 ? 2 : coldest < 10 ? 3 : 0);
    this.poke(0x2a, (this.stored(0x2a) & 0xc0) | (bleeding.some(Boolean) ? 0x20 : 0));
    if (!(this.stored(0x15) & 0x80)) return;
    const [top, bottom] = this.cellVolts;
    this.word(0x19, Math.round(this.amps * 1000));
    this.word(0x1d, Math.round((top + bottom) * 1000));
    this.word(0x1f, Math.round(top * 1000));
    this.word(0x21, Math.round((tsPercent(this.pack.cells[0]!.tempC) / 100) * 1024));
    this.word(0x26, Math.round(bottom * 1000));
    // A single measurement (ADC_RATE) turns itself off.
    if (this.stored(0x15) & 0x40) this.poke(0x15, this.stored(0x15) & 0x7f);
  }

  protected override onWrite(reg: number, value: number): void {
    this.hostS ??= 0;
    this.expired = false;
    if (reg === 0x07 && value & 0x40) {
      this.hostS = 0;
      this.poke(0x07, value & ~0x40);
    } else if (reg === 0x25) {
      if (value & 0x80) for (const [r, v] of Object.entries(RESET)) this.poke(Number(r), v);
      this.poke(0x25, RESET[0x25]!);
    }
  }
}
