// Línea P, P7.1: an I²C chip of the student's own, beside an engine: its table of registers comes as plain
// numbers (own-chip-table.ts reads and checks the text). On its own because it also runs in the emulator's
// container, where there is no zod: only sim-core's sources are there (devices/server.ts).
import { RegisterDevice } from "../sensors/i2c.ts";
import { type DeviceMaker, onBus, round } from "./catalog-kit.ts";

export const CHIP_MAX_REGISTERS = 48;
export const CHIP_MAX_INPUTS = 6;
/** What a register's `f` says. */
export const CHIP_FLAGS = { writes: 1, lowFirst: 2, signed: 4 } as const;

interface Reg {
  readonly at: number;
  readonly bytes: number;
  readonly flags: number;
  readonly mask: number;
  readonly input: number;
  readonly lsb: number;
  readonly offset: number;
}

class OwnChip extends RegisterDevice {
  readonly map: readonly Reg[];
  reads = 0;
  writes = 0;
  /** Writes to what a program cannot change, and any touch to an address the table does not have. */
  refused = 0;
  outside = 0;
  private readonly before = new Uint8Array(256);

  constructor(options: Readonly<Record<string, number>>) {
    super(options["address"] ?? 0x08);
    const n = Math.min(CHIP_MAX_REGISTERS, Math.max(0, Math.trunc(options["registers"] ?? 0)));
    this.map = Array.from({ length: n }, (_, i) => {
      const get = (key: string, or: number) => options[`r${i}${key}`] ?? or;
      return { at: get("a", 0) & 0xff, bytes: get("b", 1) === 2 ? 2 : 1, flags: get("f", 0), mask: get("m", 0xffff), input: get("i", -1), lsb: get("l", 1) || 1, offset: get("o", 0) };
    });
    this.map.forEach((r, i) => this.put(r, options[`r${i}v`] ?? 0));
  }

  private put(r: Reg, value: number): void {
    const bytes = r.bytes === 1 ? [value & 0xff] : r.flags & CHIP_FLAGS.lowFirst ? [value & 0xff, (value >> 8) & 0xff] : [(value >> 8) & 0xff, value & 0xff];
    bytes.forEach((b, i) => {
      this.poke(r.at + i, b);
      this.before[(r.at + i) & 0xff] = b;
    });
  }

  follow(values: readonly number[]): void {
    for (const r of this.map) {
      const v = values[r.input];
      if (v === undefined) continue;
      const top = r.bytes === 2 ? 0x10000 : 0x100;
      const [lo, hi] = r.flags & CHIP_FLAGS.signed ? [-top / 2, top / 2 - 1] : [0, top - 1];
      this.put(r, Math.min(hi, Math.max(lo, Math.round((v - r.offset) / r.lsb))));
    }
  }

  value(r: Reg): number {
    const a = this.stored(r.at);
    if (r.bytes === 1) return a;
    const b = this.stored(r.at + 1);
    return r.flags & CHIP_FLAGS.lowFirst ? a | (b << 8) : (a << 8) | b;
  }

  private find(reg: number): Reg | undefined {
    return this.map.find((r) => reg >= r.at && reg < r.at + r.bytes);
  }

  protected override onWrite(reg: number, value: number): void {
    const r = this.find(reg);
    const old = this.before[reg] ?? 0;
    if (!r || !(r.flags & CHIP_FLAGS.writes) || r.input >= 0) {
      if (r) this.refused++;
      else this.outside++;
      this.poke(reg, old);
      return;
    }
    const low = r.bytes === 1 || (reg === r.at) === ((r.flags & CHIP_FLAGS.lowFirst) !== 0);
    const mask = (low ? r.mask : r.mask >> 8) & 0xff;
    this.writes++;
    this.poke(reg, (this.before[reg] = (old & ~mask) | (value & mask)));
  }

  protected override onRead(reg: number): void {
    if (this.find(reg)) this.reads++;
    else this.outside++;
  }
}

/** The chip beside an engine. It shows its registers, in the table's order, and what was asked of it. */
export const ownChip: DeviceMaker = (_pins, io, options) => {
  const chip = new OwnChip(options);
  const values = Array.from({ length: CHIP_MAX_INPUTS }, (_, i) => options[`in${i}`]).filter((v) => v !== undefined);
  const move = (v: Readonly<Record<string, number>>) => {
    values.forEach((_, i) => {
      const x = v[`in${i}`];
      if (x !== undefined && Number.isFinite(x)) values[i] = x;
    });
    chip.follow(values);
  };
  move({});
  return onBus(io, chip, move, () => ({ values: chip.map.map((r) => round(chip.value(r))), reads: chip.reads, writes: chip.writes, refused: chip.refused, outside: chip.outside }));
};
