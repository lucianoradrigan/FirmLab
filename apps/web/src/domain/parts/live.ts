// Etapa 23.2–23.4: a part wired to a running board, as the page shows it. The same binding serves
// a part's «Pruébalo» and a project's simulation: which device goes next to the CPU (HC-SR04,
// keypad, WS2812 strip, only in the Uno's engine), which input the page drives (the LDR's
// voltage), and what the part does with the pins the engine reports.
import type { ModulePack, ModuleRun } from "@firmlab/pack-schema/module";
import type { PinState } from "@firmlab/sim-core";
import {
  activeBuzzerFromPin,
  dutyOf,
  type BuzzerState,
  DEVICE_MODELS,
  type ContinuousServoState,
  continuousServoFromPin,
  type DeviceModel,
  type DeviceState,
  ldrVolts,
  type MotorState,
  motorFromPins,
  passiveBuzzerFromPin,
  relayFromPin,
  type Rgb,
  type RgbCommon,
  rgbFromPins,
  type ServoState,
  servoFromPin,
  type StepperGear,
} from "@firmlab/sim-core/parts";

import { motorBlocked } from "@firmlab/sim-core/diagnosis";
import { NEEDS_CELL } from "../bench/pins";
import type { Part } from "../integration";
import { mcuPinOf } from "../project-wiring";

/** A part on a board: its module and, for each of its signals, the engine's pin name. */
export interface WiredPart {
  readonly id: string;
  readonly module: ModulePack;
  readonly pins: Readonly<Record<string, string>>;
  /** Línea T, T2b.3: the battery holder that feeds this motor (its part id). */
  readonly holder?: string | undefined;
  /** T2b.5: the leg an RGB LED's colours share. */
  readonly common?: RgbCommon | undefined;
  /** T2b.4: a stepper's gearbox. */
  readonly gear?: StepperGear | undefined;
}

/** T2c.1: a battery: a source that does not itself run from another (a regulator). */
export const isBattery = (m: ModulePack | undefined): boolean => m?.source !== undefined && m.load === undefined;

/** The source of a part's own supply on its board: the cells before a USB or a wireless one (P5); a charger or a gauge, only the cells. */
export function sourceFor(part: Pick<Part, "board" | "module">, parts: readonly Part[], moduleOf: (id: string) => ModulePack | undefined): Part | undefined {
  const all = parts.filter((x) => x.board === part.board && isBattery(moduleOf(x.module)));
  return all.find((x) => moduleOf(x.module)?.source?.cells !== undefined) ?? (NEEDS_CELL.has(part.module) ? undefined : all[0]);
}

/** T2b.3: the options of a project's part that change how it behaves, and what feeds it. */
export function wiringOf(part: Part, parts: readonly Part[], moduleOf: (id: string) => ModulePack | undefined): Pick<WiredPart, "holder" | "common" | "gear"> {
  const holder = moduleOf(part.module)?.load?.motor && part.options?.power !== "board" ? sourceFor(part, parts, moduleOf)?.id : undefined;
  return { ...(holder ? { holder } : {}), ...(part.options?.common ? { common: part.options.common } : {}), ...(part.options?.gear ? { gear: part.options.gear } : {}) };
}

/** Whether a motor has its supply: always, unless its battery holder is switched off. */
export const powered = (part: WiredPart, off: ReadonlySet<string>): boolean => part.holder === undefined || !off.has(part.holder);
const NONE_OFF: ReadonlySet<string> = new Set();

export type PartLive =
  /** Línea T, T0.5: an LED: the fraction of time lit, null without a signal. */
  | { readonly kind: "led"; readonly duty: number | null }
  | { readonly kind: "servo"; readonly state: ServoState }
  /** `powered` false: its battery holder is switched off. */
  | { readonly kind: "motor"; readonly state: MotorState; readonly powered?: boolean; /** Línea T, T5: why it stands still though asked to turn. */ readonly blocked?: "standby" | "no-pwm" | null }
  | { readonly kind: "rgb"; readonly color: Rgb; readonly driven: boolean; readonly common: RgbCommon }
  | { readonly kind: "continuous"; readonly state: ContinuousServoState }
  /** `half` null: no device reported it (an engine that does not simulate it). */
  | { readonly kind: "stepper"; readonly half: number | null; readonly lost: number; readonly coils: number; readonly problem: string; readonly rate: number; readonly gear: StepperGear; readonly powered: boolean }
  | { readonly kind: "battery"; readonly volts: number; readonly on: boolean }
  | { readonly kind: "relay"; readonly closed: boolean | null }
  | { readonly kind: "buzzer"; readonly active: boolean; readonly state: BuzzerState }
  | { readonly kind: "strip"; readonly leds: readonly Rgb[]; readonly frames: number; readonly problem: string; readonly problemNs: number }
  | { readonly kind: "distance"; readonly echoUs: number | null; readonly cm: number | null; readonly outOfRange: boolean; readonly shortTriggers: number }
  | { readonly kind: "light"; readonly pin: string }
  | { readonly kind: "keypad"; readonly pressed: string; readonly scanning: boolean }
  /** Línea P, P2: a catalogue's device: what its sheet says it shows, and its state (null: none yet). */
  | { readonly kind: "device"; readonly run: ModuleRun; readonly state: DeviceState | null }
  | { readonly kind: "none" };

/** The device the engine must run next to the CPU for this part, if any. */
export function deviceOf(part: WiredPart, leds = 8): { model: DeviceModel; pins: Record<string, string>; options: Record<string, number> } | null {
  const run = part.module.simulation.run;
  if (run) {
    if (!isDeviceModel(run.device)) return null;
    // the device's own names for its pins, over the part's signals
    const named = Object.fromEntries(Object.entries(run.pins ?? {}).flatMap(([pin, signal]) => (part.pins[signal] ? [[pin, part.pins[signal]] as const] : [])));
    return { model: run.device, pins: { ...part.pins, ...named }, options: { ...run.options, ...startingKnobs(run) } };
  }
  const model = part.module.simulation.part;
  const device: DeviceModel | null = model === "hc-sr04" ? "hc-sr04" : model === "keypad" ? "keypad" : model === "ws2812" ? "ws2812" : model === "stepper" ? "stepper" : null;
  if (!device) return null;
  return { model: device, pins: { ...part.pins }, options: device === "ws2812" ? { leds } : {} };
}

const isDeviceModel = (name: string): name is DeviceModel => (DEVICE_MODELS as readonly string[]).includes(name);

/** The controls of a catalogue's device, each at its first value. */
export const startingKnobs = (run: ModuleRun): Record<string, number> => Object.fromEntries((run.controls ?? []).map((c) => [c.id, c.value]));

/** Whether the part needs a device next to the CPU (only the Uno's engine has them). */
export const needsDevice = (part: WiredPart): boolean => deviceOf(part) !== null;

/**
 * What the part shows now: from the pins the engine reported, its device's last state, and the
 * servo's last angle (a servo holds it without a signal).
 */
export function liveOf(part: WiredPart, pins: ReadonlyMap<string, PinState>, device: DeviceState | null, lastAngle: number | null, off: ReadonlySet<string> = NONE_OFF): PartLive {
  const pin = (signal: string) => {
    const name = part.pins[signal];
    return name ? pins.get(name) : undefined;
  };
  if (part.module.source && isBattery(part.module)) return { kind: "battery", volts: part.module.source.volts, on: !off.has(part.id) };
  if (part.module.id === "led") {
    const channels = part.module.signals.flatMap((s) => pin(s.name) ?? []);
    return { kind: "led", duty: channels.length ? Math.max(...channels.map(dutyOf)) : null };
  }
  if (part.module.simulation.run) return { kind: "device", run: part.module.simulation.run, state: device };
  switch (part.module.simulation.part) {
    case "servo":
      return { kind: "servo", state: servoFromPin(pin("SIGNAL"), lastAngle) };
    case "servo-continuous":
      return { kind: "continuous", state: continuousServoFromPin(pin("SIGNAL")) };
    case "led-rgb": {
      const [r, g, b] = [pin("R"), pin("G"), pin("B")];
      const common = part.common ?? "cathode";
      return { kind: "rgb", color: rgbFromPins({ ...(r ? { R: r } : {}), ...(g ? { G: g } : {}), ...(b ? { B: b } : {}) }, common), driven: Boolean(r ?? g ?? b), common };
    }
    case "stepper":
      return {
        kind: "stepper",
        half: typeof device?.["half"] === "number" ? device["half"] : null,
        lost: Number(device?.["lost"] ?? 0),
        coils: Number(device?.["coils"] ?? 0),
        problem: String(device?.["problem"] ?? ""),
        rate: Number(device?.["rate"] ?? 0),
        gear: part.gear ?? "real",
        powered: powered(part, off),
      };
    case "dc-motor": {
      const driver = { in1: pin("AIN1"), in2: pin("AIN2"), pwm: pin("PWMA"), ...(part.pins["STBY"] ? { stby: pin("STBY") ?? ("floating" as const) } : {}) };
      return { kind: "motor", powered: powered(part, off), state: motorFromPins(driver), blocked: motorBlocked(driver) };
    }
    case "relay":
      return { kind: "relay", closed: relayFromPin(pin("IN")).closed };
    case "buzzer-active":
      return { kind: "buzzer", active: true, state: activeBuzzerFromPin(pin("IN")) };
    case "buzzer-passive":
      return { kind: "buzzer", active: false, state: passiveBuzzerFromPin(pin("IN")) };
    case "ws2812": {
      const colors = (device?.["colors"] as readonly number[] | undefined) ?? [];
      const leds: Rgb[] = [];
      for (let i = 0; i + 2 < colors.length; i += 3) leds.push({ r: colors[i] ?? 0, g: colors[i + 1] ?? 0, b: colors[i + 2] ?? 0 });
      return {
        kind: "strip",
        leds,
        frames: Number(device?.["frames"] ?? 0),
        problem: String(device?.["problem"] ?? ""),
        problemNs: Number(device?.["problemNs"] ?? 0),
      };
    }
    case "hc-sr04":
      return {
        kind: "distance",
        echoUs: typeof device?.["echoUs"] === "number" ? device["echoUs"] : null,
        cm: typeof device?.["cm"] === "number" ? device["cm"] : null,
        outOfRange: device?.["outOfRange"] === true,
        shortTriggers: Number(device?.["shortTriggers"] ?? 0),
      };
    case "ldr":
      return { kind: "light", pin: part.pins["DIVIDER"] ?? "" };
    case "keypad":
      return { kind: "keypad", pressed: String(device?.["pressed"] ?? ""), scanning: device?.["scanning"] === true };
    default:
      return { kind: "none" };
  }
}

/**
 * Línea T, T0.5: what each part of a project does now, by its id, from the pins its board's engine
 * reported (board → pin → state). A part none of whose pins said anything yet is left out.
 */
export function partsLive(
  parts: readonly Part[],
  moduleOf: (id: string) => ModulePack | undefined,
  boards: ReadonlyMap<string, ReadonlyMap<string, PinState>>,
  /** T2.5: what is known beyond the pins: a strip's colours, a servo's last angle. */
  view?: (board: string) => { readonly devices: ReadonlyMap<string, DeviceState>; readonly angles: ReadonlyMap<string, number> } | undefined,
  /** T2b.3: the battery holders switched off. */
  off: ReadonlySet<string> = NONE_OFF,
): Map<string, PartLive> {
  const out = new Map<string, PartLive>();
  for (const p of parts) {
    const module = moduleOf(p.module);
    const pins = boards.get(p.board);
    if (!module || !pins) continue;
    // The engine names a pin as the MCU does ("GPIO4"), the project as the board prints it ("4").
    const wired = Object.fromEntries(Object.entries(p.pins).map(([signal, pin]) => [signal, pins.has(pin) ? pin : mcuPinOf(pin)]));
    if (Object.values(wired).some((pin) => pins.has(pin)) || view?.(p.board)?.devices.has(p.id))
      out.set(p.id, liveOf({ id: p.id, module, pins: wired, ...wiringOf(p, parts, moduleOf) }, pins, view?.(p.board)?.devices.get(p.id) ?? null, view?.(p.board)?.angles.get(wired["SIGNAL"] ?? "") ?? null, off));
  }
  return out;
}

/** The LDR divider's voltage for a light, on a board of `vcc` volts. */
export const lightVolts = (lux: number, vcc: number): number => ldrVolts(lux, vcc);

/** The pins of each part's example on the boards that run it in the browser (the Uno, the Pi). */
export { PART_PINS as EXAMPLE_PINS } from "./pins";
