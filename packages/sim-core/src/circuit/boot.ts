import { Circuit, crossesUp, type Element, GND, type Solution } from "./solver.ts";

// Línea P, P4.4: how an ESP32-S3-WROOM-1 starts: the 3.3 V supply comes up, EN follows it through
// its resistor and capacitor, and when EN passes 0.75·VDD the chip reads its strapping pins and
// chooses where to boot from. The levels, times and internal resistors are the module's data sheet
// v1.8: tables 4-2, 4-3, 4-6 and 6-3. The circuit is solved (solver.ts), not looked up.

export const ESP32S3_BOOT = {
  /** Rails count as up from here (figure 4-2). */
  railUp: 2.8,
  /** EN: over 0.75·VDD the chip runs, under 0.25·VDD it is in reset (table 6-3). */
  high: 0.75,
  low: 0.25,
  /** The rails must be stable this long before EN leaves reset (table 4-6, tSTBL). */
  stableS: 50e-6,
  /** The strapping pins must hold still this long after EN rises (table 4-2, tH). */
  holdS: 3e-3,
  /** The weak resistors inside GPIO0 (up), GPIO45 and GPIO46 (down) (table 6-3). */
  weakOhms: 45_000,
} as const;

/** What a strapping pin has outside: nothing, a resistor to a rail, or a button to ground. */
export interface Strap {
  readonly up?: number;
  readonly down?: number;
  /** A capacitor to ground. */
  readonly farads?: number;
  readonly held?: (t: number) => boolean;
}

export interface BootCircuit {
  readonly vdd: number;
  /** How long the supply takes to come up, in a straight line (s). */
  readonly riseS: number;
  /** EN's resistor to 3.3 V and capacitor to ground; null: not there. */
  readonly enOhms: number | null;
  readonly enFarads: number | null;
  readonly enHeld?: (t: number) => boolean;
  readonly gpio0: Strap;
  readonly gpio46: Strap;
  readonly gpio45: Strap;
  readonly untilS: number;
}

export type BootMode = "spi" | "download" | "undefined";
export type BootFault = "enFloating" | "enNeverHigh" | "enBeforeRails" | "strapMoves" | "gpio45High" | "strapUnclear";

/** One start: EN rises, the straps are read. */
export interface BootStart {
  readonly t: number;
  readonly mode: BootMode;
  readonly gpio0: number;
  readonly gpio46: number;
  readonly gpio45: number;
}
export interface BootRun {
  readonly samples: readonly { readonly t: number; readonly vdd: number; readonly en: number; readonly gpio0: number; readonly gpio46: number }[];
  /** When EN reaches 0.75·VDD the first time (s). */
  readonly releasedAt: number | null;
  /** From the rails being up to EN leaving reset (s): tSTBL. */
  readonly stable: number | null;
  readonly starts: readonly BootStart[];
  readonly faults: readonly BootFault[];
}

/** GPIO0 = 1 runs the program from the flash; GPIO0 = 0 with GPIO46 = 0 waits for a download; 0 and 1 is not in the table. */
export const bootMode = (gpio0: boolean, gpio46: boolean): BootMode => (gpio0 ? "spi" : gpio46 ? "undefined" : "download");

function strap(pin: string, s: Strap, inside: "up" | "down"): Element[] {
  const weak = ESP32S3_BOOT.weakOhms;
  return [
    { kind: "resistor", a: inside === "up" ? "vdd" : GND, b: pin, ohms: weak },
    ...(s.up ? [{ kind: "resistor", a: "vdd", b: pin, ohms: s.up } as const] : []),
    ...(s.down ? [{ kind: "resistor", a: pin, b: GND, ohms: s.down } as const] : []),
    ...(s.farads ? [{ kind: "capacitor", a: pin, b: GND, farads: s.farads } as const] : []),
    ...(s.held ? [{ kind: "switch", a: pin, b: GND, closed: s.held } as const] : []),
  ];
}

export function simulateBoot(c: BootCircuit, steps = 2000): BootRun {
  const { high, low, railUp, stableS, holdS } = ESP32S3_BOOT;
  const vdd = (t: number) => (c.riseS <= 0 ? c.vdd : c.vdd * Math.min(1, Math.max(0, t) / c.riseS));
  const elements: Element[] = [
    { kind: "source", plus: "vdd", minus: GND, volts: vdd, name: "supply" },
    // An input's own capacitance (table 6-3, 2 pF), so that EN with nothing on it is a node.
    { kind: "capacitor", a: "en", b: GND, farads: 2e-12 },
    ...(c.enOhms ? [{ kind: "resistor", a: "vdd", b: "en", ohms: c.enOhms } as const] : []),
    ...(c.enFarads ? [{ kind: "capacitor", a: "en", b: GND, farads: c.enFarads } as const] : []),
    ...(c.enHeld ? [{ kind: "switch", a: "en", b: GND, closed: c.enHeld } as const] : []),
    ...strap("gpio0", c.gpio0, "up"),
    ...strap("gpio46", c.gpio46, "down"),
    ...strap("gpio45", c.gpio45, "down"),
  ];
  const run = new Circuit(elements).run(c.untilS, c.untilS / steps);
  const level = (s: Solution, pin: string): boolean | null => (s.volts(pin) >= high * s.volts("vdd") ? true : s.volts(pin) <= low * s.volts("vdd") ? false : null);
  const samples = run.map((s) => ({ t: s.t, vdd: s.volts("vdd"), en: s.volts("en"), gpio0: s.volts("gpio0"), gpio46: s.volts("gpio46") }));
  const faults = new Set<BootFault>();
  if (!c.enOhms) faults.add("enFloating");
  const releasedAt = c.enOhms ? crossesUp(run, "en", (s) => Math.max(high * s.volts("vdd"), high * railUp)) : null;
  const railsAt = crossesUp(run, "vdd", Math.min(railUp, c.vdd));
  const leaves = c.enOhms ? crossesUp(run, "en", low * c.vdd) : null;
  const stable = railsAt !== null && leaves !== null ? leaves - railsAt : null;
  if (c.enOhms && releasedAt === null) faults.add("enNeverHigh");
  if (stable !== null && stable < stableS) faults.add("enBeforeRails");
  const starts: BootStart[] = [];
  let reset = true;
  run.forEach((s, k) => {
    if (!c.enOhms || s.volts("vdd") < railUp) return;
    if (reset && s.volts("en") >= high * s.volts("vdd")) {
      reset = false;
      const levels = { gpio0: level(s, "gpio0"), gpio46: level(s, "gpio46"), gpio45: level(s, "gpio45") };
      if (Object.values(levels).includes(null)) faults.add("strapUnclear");
      if (levels.gpio45) faults.add("gpio45High");
      // They must not move while the chip reads them.
      for (let j = k; j < run.length && run[j]!.t <= s.t + holdS; j++)
        if (level(run[j]!, "gpio0") !== levels.gpio0 || level(run[j]!, "gpio46") !== levels.gpio46) faults.add("strapMoves");
      starts.push({ t: s.t, mode: levels.gpio0 === null || levels.gpio46 === null ? "undefined" : bootMode(levels.gpio0, levels.gpio46), gpio0: s.volts("gpio0"), gpio46: s.volts("gpio46"), gpio45: s.volts("gpio45") });
    } else if (!reset && s.volts("en") <= low * s.volts("vdd")) reset = true;
  });
  return { samples, releasedAt, stable, starts, faults: [...faults] };
}
