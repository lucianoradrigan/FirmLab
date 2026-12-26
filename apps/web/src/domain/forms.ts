import type { ChipForm, ChipNeed, ModulePack } from "@firmlab/pack-schema/module";
import type { Part } from "./integration";

// Línea P, P1: a part used as a bare chip instead of its module (breakout). The module already
// carries what the chip needs around it; the bare chip does not, so the project adds each thing as
// a real component (netlist.ts) and the checks say what is missing when the student takes one out.
// The firmware does not change: the same signals go to the same pins. Pure.

/** The chip a part is used as, or undefined when it is its module, as always. */
export function chipOf(part: Part, module: ModulePack | undefined): ChipForm | undefined {
  return part.options?.form === "chip" ? module?.forms?.chip : undefined;
}

/** What the student took out from around the chip. */
export const omitted = (part: Part, id: string): boolean => part.options?.omit?.includes(id) ?? false;

/**
 * The volts of the rail a chip takes from its board: the logic level when its I/O supply admits it,
 * else the board's 3.3 V (a 3.6 V sensor on an Uno).
 */
export function chipRail(chip: ChipForm, logic: number): number {
  return logic <= ioMax(chip) ? logic : 3.3;
}

/** The highest voltage of the supply its signals are referred to: VDDIO, or VDD when it has one supply. */
function ioMax(chip: ChipForm): number {
  const io = chip.supplies.filter((s) => chip.pins.find((p) => p.num === s.pin)?.net === "io");
  return Math.min(...(io.length ? io : chip.supplies).map((s) => s.max));
}

/** Where each pin of the chip ends: a rail, a signal of the part, a capacitor of its own, or nothing. */
export type ChipEnd =
  | { readonly to: "supply" | "io" | "gnd" }
  | { readonly to: "signal"; readonly signal: string }
  /** A node of its own: the need that uses it is in place. */
  | { readonly to: "own" }
  /** Left open: on purpose (an output nobody reads), or because its need is missing. */
  | { readonly to: "open"; readonly missing: boolean };

export function chipEnd(chip: ChipForm, part: Part, num: string, address: number | undefined): ChipEnd {
  const pin = chip.pins.find((p) => p.num === num);
  if (pin?.signal) return { to: "signal", signal: pin.signal };
  if (pin?.net === "open") return { to: "open", missing: false };
  if (pin?.net) return { to: pin.net };
  const need = chip.needs.find((n) => "pin" in n && n.pin === num && n.kind !== "decoupling" && n.kind !== "regulator");
  if (!need || omitted(part, need.id)) return { to: "open", missing: true };
  if (need.kind === "tie") return { to: need.to };
  if (need.kind === "address") {
    const strap = need.straps.find((s) => s.address === address) ?? need.straps[0];
    if (!strap) return { to: "open", missing: true };
    return strap.to === "gnd" || strap.to === "io" ? { to: strap.to } : { to: "signal", signal: strap.to };
  }
  return { to: "own" };
}

/** A capacitor as the page writes it: "100n" → "100 nF", "2.2u" → "2.2 µF", with the reader's decimal mark. */
export const farads = (value: string, number: (n: number) => string = String): string =>
  value.replace(/^([\d.]+)([pnu])$/, (_, n: string, u: string) => `${number(Number(n))} ${u === "u" ? "µ" : u}F`);

/** What is wrong around a chip, for the wiring checks. */
export type ChipFault =
  | { readonly kind: "chipMissing"; readonly part: string; readonly need: Exclude<ChipNeed["kind"], "regulator" | "i2c-pullups">; readonly id: string; readonly pin: string }
  | { readonly kind: "chipSupply"; readonly part: string; readonly pin: string; readonly volts: number; readonly min: number; readonly max: number; /** The regulator to put back, when it is what is missing. */ readonly id?: string }
  | { readonly kind: "chipLevel"; readonly part: string; readonly logic: number; readonly max: number };

export function chipFaults(part: Part, chip: ChipForm, logic: number | undefined): ChipFault[] {
  const out: ChipFault[] = [];
  const name = (num: string) => chip.pins.find((p) => p.num === num)?.name ?? num;
  for (const n of chip.needs) {
    // The bus's pull-ups belong to the board's I²C (i2cNoPullups); a missing regulator shows as a wrong supply.
    if (n.kind === "i2c-pullups" || n.kind === "regulator" || !omitted(part, n.id)) continue;
    out.push({ kind: "chipMissing", part: part.id, need: n.kind, id: n.id, pin: name(n.pin) });
  }
  if (logic === undefined) return out;
  const rail = chipRail(chip, logic);
  for (const s of chip.supplies) {
    const regulator = chip.needs.find((n) => n.kind === "regulator" && n.pin === s.pin);
    const volts = regulator?.kind === "regulator" && !omitted(part, regulator.id) ? regulator.volts : rail;
    if (volts < s.min || volts > s.max) out.push({ kind: "chipSupply", part: part.id, pin: name(s.pin), volts, min: s.min, max: s.max, ...(regulator ? { id: regulator.id } : {}) });
  }
  if (logic > chip.inputs.max) out.push({ kind: "chipLevel", part: part.id, logic, max: chip.inputs.max });
  return out;
}
