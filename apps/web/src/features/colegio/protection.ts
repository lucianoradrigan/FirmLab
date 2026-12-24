import { pinChoices } from "@/domain/connections/autowire";
import type { Part, ProjectState } from "@/domain/integration";
import type { Netlist } from "@/domain/schematic/netlist";
import { DEFAULT_LEDS } from "@/domain/project-wiring";
import { catalog } from "@/platform/module-registry";

import { ON_HOLDER } from "./power";

// Etapa 26.6: Colegio connects with the Projects engine. A part added is wired on its own (the
// pins the engine prefers, only the Uno's simple ones), and what keeps it safe, which the netlist
// adds (the LED's resistor, the light sensor's divider, the servo's own supply), is said in plain
// words.

const UNO = "arduino-uno-r3";
/** The pins Colegio offers: D2–D13 and A0–A5 (never D0/D1, the USB's serial). */
export const colegioPin = (pin: string): boolean => /^P[BCD][0-7]$/.test(pin) && pin !== "PD0" && pin !== "PD1";

/** The pins for a new part: each signal to the engine's best free Colegio pin. */
export function autoPins(state: ProjectState, part: Part): Record<string, string> {
  const mod = catalog.module(part.module);
  const pins: Record<string, string> = {};
  if (!mod) return pins;
  const others = (state.parts ?? []).filter((p) => p.id !== part.id);
  for (const s of mod.signals) {
    const now: ProjectState = { ...state, parts: [...others, { ...part, pins }] };
    // A digital signal on D2–D13 first; A0–A5 stay for what is analog.
    const analog = s.needs === "adc";
    const choice = pinChoices(now, catalog, UNO, part.id, s.needs)
      .filter((c) => (c.level === "best" || c.level === "ok") && colegioPin(c.pin) && !Object.values(pins).includes(c.pin) && c.reason.kind !== "shared")
      .sort((a, b) => Number(analog ? !a.pin.startsWith("PC") : a.pin.startsWith("PC")) - Number(analog ? !b.pin.startsWith("PC") : b.pin.startsWith("PC")))[0];
    if (choice) pins[s.name] = choice.pin;
  }
  return pins;
}

export type ProtectionKind = "led" | "button" | "light" | "lower" | "shifter" | "supply" | "battery" | "strip";

export interface Protection {
  readonly part: string;
  readonly kind: ProtectionKind;
  /** The resistor's value ("220", "10k"), when there is one. */
  readonly value?: string;
  /** The strip: its current at full white, mA. */
  readonly ma?: number;
}

const KIND: Readonly<Record<string, ProtectionKind>> = {
  led: "led",
  "pullup-button": "button",
  divider: "light",
  "divider-out": "lower",
  "divider-suggested": "lower",
  shifter: "shifter",
};

/** What the netlist adds to keep each part safe, one line per part and reason. */
export function protectionsOf(n: Netlist, state: ProjectState): Protection[] {
  const out: Protection[] = [];
  const seen = new Set<string>();
  for (const c of n.components) {
    if (!c.note) continue;
    const [why = "", part = ""] = c.note.split(":");
    const kind = KIND[why];
    if (!kind || seen.has(`${kind}:${part}`)) continue;
    seen.add(`${kind}:${part}`);
    out.push({ part, kind, ...(c.symbol === "resistor" ? { value: c.value } : {}) });
  }
  for (const p of state.parts ?? []) {
    const mod = catalog.module(p.module);
    // Línea T, T2b: a motor on the holder, and a strip with its sum, each with its own sentence.
    if (mod && ON_HOLDER.has(mod.id)) out.push({ part: p.id, kind: "battery" });
    else if (mod?.load?.perUnitMa) out.push({ part: p.id, kind: "strip", value: String(p.options?.leds ?? DEFAULT_LEDS), ma: (p.options?.leds ?? DEFAULT_LEDS) * mod.load.perUnitMa });
    else if (mod?.load?.supply === "separate" && (p.options?.power ?? "separate") === "separate") out.push({ part: p.id, kind: "supply" });
  }
  return out;
}
