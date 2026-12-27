import { bq25895 as spec, type ChargeState, chargeStep, startCharge, tsPercent } from "../power/charger.ts";
import { type CellSpec, type CellState, INR18650P28A, resistance, stepCell } from "../power/cells.ts";
import { RegisterDevice } from "./i2c.ts";

// Línea P, P5: the BQ25895, a switching charger for one cell set over I²C (TI SLUSC88C, section 8.4),
// with the cell it charges. The registers a charge uses: input limit (REG00), measuring (REG02),
// enable (REG03), current (REG04), ends (REG05), voltage (REG06), watchdog and timers (REG07), status
// (REG0B), faults (REG0C) and what it measures (REG0E–REG12). The rest keep what is written, with no
// effect. By itself, with /CE low, it charges at 2.048 A as soon as it has an input. If the program does not come back within its watchdog's time, its settings go back to their reset.

const RESET: Readonly<Record<number, number>> = { 0x00: 0x08, 0x01: 0x05, 0x02: 0x3d, 0x03: 0x3a, 0x04: 0x20, 0x05: 0x13, 0x06: 0x5e, 0x07: 0x9d, 0x08: 0x03, 0x09: 0x44, 0x0a: 0x93, 0x0d: 0x12 };
/** What the watchdog takes back: the charge's settings, not the input's. */
const WATCHED = [0x03, 0x04, 0x05, 0x06, 0x07] as const;
const WATCHDOG_S = [Number.POSITIVE_INFINITY, 40, 80, 160] as const;

export interface ChargerSupply {
  readonly volts: number;
  readonly amps: number;
}

export class Bq25895 extends RegisterDevice {
  private charge: ChargeState;
  private readonly cell: CellSpec;
  private hostS: number | null = null;
  private expired = false;
  private measureS = 0;
  volts = 0;
  amps = 0;
  junctionC = 25;
  on = false;
  /** Its /CE pin: high, it does not charge whatever its registers say (p. 4; high from 1.3 V, p. 11). */
  ce: 0 | 1 = 0;

  constructor(soc = 0.3, cell: CellSpec = INR18650P28A) {
    super(0x6a, RESET);
    this.cell = cell;
    this.charge = startCharge({ soc, tempC: 25 });
  }
  setCell(c: Partial<CellState>): void {
    this.charge = startCharge({ ...this.charge.cell, ...c });
  }
  get state(): ChargeState {
    return this.charge;
  }
  /** What the registers ask for. */
  get settings(): { fastA: number; termA: number; fullV: number; inputA: number; enabled: boolean; hiZ: boolean } {
    const r = (reg: number) => this.stored(reg);
    return {
      fastA: Math.min(5.056, (r(0x04) & 0x7f) * 0.064),
      termA: 0.064 + (r(0x05) & 0x0f) * 0.064,
      fullV: Math.min(4.608, 3.84 + (r(0x06) >> 2) * 0.016),
      inputA: 0.1 + (r(0x00) & 0x3f) * 0.05,
      enabled: (r(0x03) & 0x10) !== 0,
      hiZ: (r(0x00) & 0x80) !== 0,
    };
  }

  /** `dt` seconds of the program's time, in which the cell lives `fast` times more. */
  step(dt: number, supply: ChargerSupply | null, ambientC: number, loadA = 0, fast = 1): void {
    if (this.hostS !== null) {
      this.hostS += dt;
      if (this.hostS > WATCHDOG_S[(this.stored(0x07) >> 4) & 3]!) {
        for (const reg of WATCHED) this.poke(reg, RESET[reg]!);
        this.poke(0x00, this.stored(0x00) & 0x3f);
        this.poke(0x02, this.stored(0x02) & 0x3f);
        this.hostS = null;
        this.expired = true;
      }
    }
    const s = this.settings;
    const good = supply !== null && supply.volts >= 3.9 && supply.volts <= 14;
    this.on = good && this.ce === 0 && s.enabled && !s.hiZ && s.fastA > 0;
    const input = good && !s.hiZ ? { volts: supply.volts, amps: Math.min(supply.amps, s.inputA) } : { volts: 0, amps: 0 };
    const charger = { ...spec(this.on ? s.fastA : 0, s.termA), preA: 0.064 + (this.stored(0x05) >> 4) * 0.064, fullV: s.fullV, rechargeV: s.fullV - (this.stored(0x06) & 1 ? 0.2 : 0.1), preV: this.stored(0x06) & 2 ? 3.0 : 2.8 };
    let left = dt * fast;
    while (left > 1e-9) {
      const h = Math.min(5, left);
      left -= h;
      if (this.on) {
        const n = chargeStep({ charger, spec: this.cell, input, ambientC, loadA, powerPath: true }, this.charge, h);
        this.charge = n.state;
        this.volts = n.volts;
        this.amps = n.amps;
        this.junctionC = n.junctionC;
      } else {
        // Not charging: what the equipment takes comes from the cell, unless the input gives it.
        const amps = input.amps >= loadA ? 0 : input.amps - loadA;
        const n = stepCell(this.cell, this.charge.cell, amps, h, ambientC);
        this.charge = { ...startCharge(n.cell) };
        this.amps = amps;
        this.volts = n.volts;
        this.junctionC = ambientC;
      }
    }
    if (dt === 0) this.volts = stepCell(this.cell, this.charge.cell, 0, 0, ambientC).volts;
    this.report(good && supply ? supply : null, ambientC, loadA, dt);
  }

  private report(supply: ChargerSupply | null, ambientC: number, loadA: number, dt: number): void {
    const { stage } = this.charge;
    const charging = { precharge: 1, current: 2, voltage: 2, done: 3 }[stage as string] ?? 0;
    this.poke(0x0b, (supply ? 0x60 : 0) | ((this.on ? charging : 0) << 3) | (supply ? 0x04 : 0) | 0x02 | (this.volts < 3.5 ? 1 : 0));
    const cold = this.charge.cell.tempC < 0;
    const hot = this.charge.cell.tempC > 45;
    this.poke(0x0c, (this.expired || this.hostS === null ? 0x80 : 0) | (stage === "timeout" ? 0x30 : 0) | (cold ? 1 : hot ? 2 : 0));
    this.poke(0x14, 0x39);
    // It measures when asked: once (CONV_START, that clears itself) or every second (CONV_RATE).
    const how = this.stored(0x02);
    this.measureS += dt;
    if (!(how & 0x80) && !(how & 0x40 && this.measureS >= 1)) return;
    this.measureS = 0;
    this.poke(0x02, how & 0x7f);
    const steps = (v: number, from: number, lsb: number) => Math.max(0, Math.min(0x7f, Math.round((v - from) / lsb)));
    this.poke(0x0e, steps(this.volts, 2.304, 0.02));
    this.poke(0x0f, steps(supply ? Math.max(3.5, this.volts + 0.05) : this.volts - loadA * resistance(this.cell, ambientC) * 0.2, 2.304, 0.02));
    this.poke(0x10, steps(tsPercent(this.charge.cell.tempC), 21, 0.465));
    this.poke(0x11, (supply ? 0x80 : 0) | (supply ? steps(supply.volts, 2.6, 0.1) : 0));
    this.poke(0x12, steps(Math.max(0, this.amps), 0, 0.05));
  }

  protected override onWrite(reg: number, value: number): void {
    // Writing makes the program its host, and its watchdog starts to count.
    this.hostS ??= 0;
    this.expired = false;
    if (reg === 0x03 && value & 0x40) {
      this.hostS = 0;
      this.poke(0x03, value & ~0x40);
    } else if (reg === 0x14 && value & 0x80) for (const [r, v] of Object.entries(RESET)) this.poke(Number(r), v);
  }
}
