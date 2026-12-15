import type { ModulePack } from "@firmlab/pack-schema/module";

// The Sensors page (#/boards/sensors, and the chip home's power list): which sensors sit on the active board and which are in the
// catalogue, and supply currents written in the unit that reads best (mA, µA or nA).

/** A sensor soldered on a board, as its kit lists it (board.json `onboard`, kind "sensor"). */
export interface OnboardSensor {
  readonly name: string;
  readonly bus: string;
  readonly address?: string;
}

/** One card: the catalogue part when there is one, or only what the board's kit says. */
export interface SensorSheet {
  readonly key: string;
  readonly name: string;
  readonly bus: string;
  /** I²C address the board uses (onboard) or the part's default ("0x76"). */
  readonly address?: string;
  readonly module?: ModulePack;
}

/** An I²C address as datasheets write it: 0x76. */
export const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/** The catalogue part an onboard sensor is: same id, or a name that starts with its name. */
export function moduleFor(name: string, modules: readonly ModulePack[]): ModulePack | undefined {
  const key = name.trim().toLowerCase();
  return modules.find((m) => m.id === key || m.name.toLowerCase().startsWith(`${key} `) || m.name.toLowerCase() === key);
}

/**
 * The board's own sensors first (with the catalogue part when there is one), then every other
 * catalogue sensor, by name.
 */
export function sensorSheets(
  onboard: readonly OnboardSensor[],
  modules: readonly ModulePack[],
): { onBoard: readonly SensorSheet[]; catalogue: readonly SensorSheet[] } {
  const sensors = modules.filter((m) => m.kind === "sensor");
  const used = new Set<string>();
  const onBoard = onboard.map((s): SensorSheet => {
    const module = moduleFor(s.name, sensors);
    if (module) used.add(module.id);
    return { key: `board-${s.name}`, name: s.name, bus: s.bus, address: s.address, module };
  });
  const catalogue = sensors
    .filter((m) => !used.has(m.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((m): SensorSheet => ({ key: m.id, name: m.name, bus: m.bus, address: m.i2c ? hex(m.i2c.default) : undefined, module: m }));
  return { onBoard, catalogue };
}

/**
 * A current in mA as a value and the unit it reads best in: 340 mA, 685 µA, 0.1 µA (as datasheets
 * write it), and nA only below that.
 */
export function currentIn(mA: number): { value: number; unit: "mA" | "µA" | "nA" } {
  if (mA >= 1) return { value: mA, unit: "mA" };
  if (mA >= 0.0001) return { value: Math.round(mA * 1e6) / 1e3, unit: "µA" };
  return { value: Math.round(mA * 1e9) / 1e3, unit: "nA" };
}

/** A datasheet current: its typical value, or its range when the document gives only min and max. */
export function currentText(
  c: { readonly min?: number; readonly typ?: number; readonly max?: number },
  num: (v: number) => string,
): string {
  const one = (mA: number) => {
    const { value, unit } = currentIn(mA);
    return `${num(value)} ${unit}`;
  };
  if (c.typ !== undefined) return one(c.typ);
  if (c.min !== undefined && c.max !== undefined) {
    const lo = currentIn(c.min);
    const hi = currentIn(c.max);
    return lo.unit === hi.unit ? `${num(lo.value)}–${num(hi.value)} ${hi.unit}` : `${one(c.min)} – ${one(c.max)}`;
  }
  return c.max !== undefined ? `≤ ${one(c.max)}` : "";
}
