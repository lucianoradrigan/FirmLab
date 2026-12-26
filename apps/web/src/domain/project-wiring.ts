import type { McuPack } from "@firmlab/pack-schema/mcu";
import { dutyLimit, fuseFor, sourceFit } from "@firmlab/sim-core/systems";
import { checkIot, describeIot } from "./iot";
import type { ModulePack } from "@firmlab/pack-schema/module";
import { type Board, classifyPin, runsLinux } from "./board";
import { CONVERTERS, isFiveVolt, ON_REGULATOR, suits } from "./bench/pins";
import type { Part, ProjectState } from "./integration";
import { type ChipFault, chipFaults, chipOf } from "./forms";

// Etapa 13.6: the wiring of a multi-board project, checked against the data the packs already
// have (board headers and logic level, each MCU's pin functions, each part's module.json). Pure:
// the caller hands in a catalogue, so the rules test without the registries.

export interface Catalog {
  board(id: string): Board | undefined;
  mcu(id: string): McuPack | undefined;
  module(id: string): ModulePack | undefined;
  /** Etapa 21.5: the LEDs soldered on a board, as its kit lists them (for the code generator). */
  onboardLeds?(id: string): readonly OnboardLed[];
}

/** An LED on the board itself (packs/boards/<id>/board.json, `onboard` of kind "led"). */
export interface OnboardLed {
  readonly label: string;
  readonly pin: string;
  readonly activeLow: boolean;
  readonly color?: string;
}

export type SignalNeed = ModulePack["signals"][number]["needs"];
type Kind = "gpio" | "adc" | "pwm" | "i2c" | "spi" | "uart";

const KIND: Readonly<Record<SignalNeed, Kind>> = {
  "gpio-in": "gpio",
  "gpio-out": "gpio",
  adc: "adc",
  pwm: "pwm",
  "i2c-sda": "i2c",
  "i2c-scl": "i2c",
  "spi-mosi": "spi",
  "spi-miso": "spi",
  "spi-sck": "spi",
  "spi-cs": "spi",
  "uart-tx": "uart",
  "uart-rx": "uart",
};

/** How each need shows in an MCU pack's pin functions ("ADC1_IN1", "OC1A (Timer1 PWM)", "SDA (TWI/I2C)"…). */
const FUNCTION: Readonly<Record<Exclude<SignalNeed, "gpio-in" | "gpio-out">, RegExp>> = {
  adc: /\bADC/i,
  pwm: /PWM|\bOC\d[AB]?\b|\bTIM\d+_CH\d/i,
  // Etapa 26.2: also after an underscore, as ST names them (I2C1_SDA, SPI1_MOSI, SPI1_NSS).
  "i2c-sda": /(?:\b|_)SDA\b/i,
  "i2c-scl": /(?:\b|_)SCL\b/i,
  "spi-mosi": /(?:\b|_)(?:MOSI|SDI)\b/i,
  "spi-miso": /(?:\b|_)MISO\b/i,
  "spi-sck": /(?:\b|_)(?:SCK|SCLK)\b/i,
  "spi-cs": /(?:\b|_)(?:SS|NSS|CE\d|CS)\b/i,
  "uart-tx": /\bTXD?\b|_TX\b/i,
  "uart-rx": /\bRXD?\b|_RX\b/i,
};

/** The MCU pin behind a header pin: the ESP32-S3 DevKitC names its pins by GPIO number. */
export const mcuPinOf = (pin: string): string => (/^\d+$/.test(pin) ? `GPIO${pin}` : pin);

/**
 * Header pins that are never an I/O, whatever a kit's classes say (Etapa 26.3): the Uno's NC,
 * IOREF and AREF; a relay's contacts and a cell's terminals (IM-V2).
 */
const NOT_IO = /^(NC|N\/C|IOREF|AREF|VIN|PWR_IN|NO|COM|PSW|CELL_[NP])$/i;

/** The header pins a part can use: every pin but power and ground, each once, in header order. */
export function usablePins(board: Board): string[] {
  const pins = board.headers.flatMap((h) => h.pins);
  return [...new Set(pins)].filter((p) => {
    if (NOT_IO.test(p)) return false;
    const c = classifyPin(board, p);
    return c === "safe" || c === "avoid";
  });
}

export type Fit = "yes" | "no" | "unknown";

/**
 * Whether a header pin can carry a signal: any I/O pin reads or drives a level; the rest needs the
 * function in the MCU pack's pin list (or the MCU's signal matrix). When the pack's list is not
 * complete, a missing function is "unknown", not "no".
 */
export function pinFits(board: Board, mcu: McuPack | undefined, pin: string, need: SignalNeed): Fit {
  if (!usablePins(board).includes(pin)) return "no";
  // Etapa 26.2: a chip select is driven by software like any output: every I/O pin can be one.
  if (need === "gpio-in" || need === "gpio-out" || need === "spi-cs") return "yes";
  if (!mcu) return "unknown";
  const kind = KIND[need];
  if (kind !== "adc" && kind !== "gpio" && mcu.gpioMatrix?.kinds.includes(kind)) return "yes";
  const info = mcu.pins.find((p) => p.name === mcuPinOf(pin));
  if (!info) return "unknown";
  if (info.functions.some((f) => FUNCTION[need].test(f))) return "yes";
  return mcu.functionsComplete ? "no" : "unknown";
}

/** The I²C address a part answers on: the one the student chose, else its usual strap. */
export const addressOf = (part: Part, module: ModulePack | undefined): number | undefined =>
  part.address ?? module?.i2c?.default;

export type WiringWarning =
  | { readonly kind: "unknownModule"; readonly part: string }
  | { readonly kind: "partOffBoard"; readonly part: string }
  | { readonly kind: "unwired"; readonly part: string; readonly signal: string }
  | { readonly kind: "notAPin"; readonly part: string; readonly signal: string; readonly pin: string }
  | { readonly kind: "wrongPin"; readonly part: string; readonly signal: string; readonly pin: string; readonly need: SignalNeed }
  | { readonly kind: "unsure"; readonly part: string; readonly signal: string; readonly pin: string; readonly need: SignalNeed }
  | { readonly kind: "avoidPin"; readonly part: string; readonly signal: string; readonly pin: string }
  | { readonly kind: "pinTaken"; readonly board: string; readonly pin: string; readonly users: readonly string[] }
  | { readonly kind: "badAddress"; readonly part: string; readonly address: number }
  | { readonly kind: "addressClash"; readonly board: string; readonly address: number; readonly parts: readonly string[] }
  | { readonly kind: "overVoltage"; readonly part: string; readonly volts: number; readonly logic: number }
  | { readonly kind: "supplyLow"; readonly part: string; readonly min: number; readonly logic: number }
  | { readonly kind: "supplyHigh"; readonly part: string; readonly max: number; readonly logic: number }
  /** Etapa 23.4: a motor, a servo or a strip fed from a pin (error), or from the board's 5 V (warn). */
  | { readonly kind: "pinPower"; readonly part: string }
  | { readonly kind: "boardPower"; readonly part: string }
  /** A strip's current at full white (LEDs × mA per LED): an error off the board, a figure to size the supply otherwise. */
  | { readonly kind: "stripCurrent"; readonly part: string; readonly ma: number; readonly leds: number; readonly fromBoard: boolean }
  /** An input whose high is a fraction of the part's own supply, above the board's logic (WS2812B data at 5 V). */
  | { readonly kind: "logicLow"; readonly part: string; readonly need: number; readonly logic: number }
  /** Línea T, T2c.2: a battery against what it feeds, checked full and nearly empty. */
  | { readonly kind: "sourceVolts"; readonly part: string; readonly source: string; readonly why: SourceWhy; readonly sure: boolean; readonly from: number; readonly to: number; readonly min: number; readonly max: number }
  /** What the loads ask for against what the source gives, A. */
  | { readonly kind: "sourceAmps"; readonly source: string; readonly amps: number; readonly max: number }
  /** A LiPo's fuse for its loads, A. */
  | { readonly kind: "fuse"; readonly source: string; readonly amps: number; readonly fuse: number }
  /** A motor made for less than the battery gives: the PWM's limit, %. */
  | { readonly kind: "motorDuty"; readonly part: string; readonly rated: number; readonly max: number; readonly duty: number }
  /** A regulator with no battery to run from. */
  | { readonly kind: "regulatorAlone"; readonly part: string }
  | { readonly kind: "levelShift"; readonly link: number; readonly from: number; readonly to: number }
  | { readonly kind: "logicUnknown"; readonly board: string }
  | { readonly kind: "wireNotAPin"; readonly link: number; readonly wire: number; readonly board: string; readonly pin: string }
  /** Etapa 26.2: two SPI parts on one chip select: both answer at once. */
  | { readonly kind: "csShared"; readonly board: string; readonly pin: string; readonly parts: readonly string[] }
  /** A UART wire from a TX to a TX (or RX to RX): nothing gets through. */
  | { readonly kind: "uartSame"; readonly link: number; readonly wire: number; readonly role: "tx" | "rx" }
  /** I²C parts on a board without pull-ups, after the student took FirmLab's out. */
  | { readonly kind: "i2cNoPullups"; readonly board: string }
  /** Línea P, P1: what a bare chip is missing, or cannot take. */
  | ChipFault;

export type SourceWhy = "too-low" | "too-high" | "low-when-empty" | "high-when-full";

/** How much a warning matters: a mistake, a risk to look at, or something the data cannot settle. */
export type Severity = "error" | "warn" | "check";

export function severityOf(w: WiringWarning): Severity {
  switch (w.kind) {
    case "unknownModule":
    case "partOffBoard":
    case "notAPin":
    case "wrongPin":
    case "pinTaken":
    case "badAddress":
    case "addressClash":
    case "overVoltage":
    case "wireNotAPin":
    case "pinPower":
    case "csShared":
    case "uartSame":
      return "error";
    case "sourceAmps":
    case "chipSupply":
    case "chipLevel":
      return "error";
    // A pin that floats or misses its capacitor does not work; without decoupling it may, for a while.
    case "chipMissing":
      return w.need === "decoupling" || w.need === "pullup" ? "warn" : "error";
    case "sourceVolts":
      return w.sure ? "error" : "warn";
    case "motorDuty":
    case "regulatorAlone":
      return "warn";
    case "fuse":
      return "check";
    case "stripCurrent":
      return w.fromBoard ? "error" : "check";
    case "boardPower":
    case "logicLow":
      return "warn";
    case "unwired":
    case "avoidPin":
    case "supplyLow":
    case "supplyHigh":
    case "levelShift":
    case "i2cNoPullups":
      return "warn";
    case "unsure":
    case "logicUnknown":
      return "check";
  }
}

/** A strip's LEDs when the project does not say (the examples' strip of 8). */
export const DEFAULT_LEDS = 8;

/** Buses that are wires between the boards (a level matters); radio and USB links are not. */
const WIRED = new Set(["uart", "i2c", "spi", "can"]);

/** Lines parts share on a bus: SDA and SCL, and SPI's MOSI, MISO and SCK (Etapa 26.2). */
const SHARED_LINES: ReadonlySet<SignalNeed> = new Set(["i2c-sda", "i2c-scl", "spi-mosi", "spi-miso", "spi-sck"]);

/**
 * Etapa 26.3: what a link's wire is on each board, by its place in the link (as linkWires writes
 * them): I²C SDA then SCL, SPI MOSI, MISO, SCK, CS; a UART's first wire is the TX of `from` and the
 * RX of `to`. A part on the same line of the same bus shares it, as on any bus.
 */
export function linkNeed(bus: string, wire: number, end: "from" | "to"): SignalNeed | undefined {
  if (bus === "i2c") return (["i2c-sda", "i2c-scl"] as const)[wire];
  if (bus === "spi") return (["spi-mosi", "spi-miso", "spi-sck", "spi-cs"] as const)[wire];
  if (bus === "uart") return wire === 0 ? (end === "from" ? "uart-tx" : "uart-rx") : wire === 1 ? (end === "from" ? "uart-rx" : "uart-tx") : undefined;
  return undefined;
}

/** Whether a pin is a TX or an RX of its board (Etapa 26.2), for the crossed-UART check. */
export type UartRole = (board: string, pin: string) => "tx" | "rx" | null;

/**
 * Everything wrong or doubtful in the parts and the wires, errors first. Etapa 26.2: with
 * `uartRole`, a UART wire from TX to TX is an error; with `hasPullups`, an I²C bus without them a
 * warning.
 */
export function checkWiring(p: ProjectState, cat: Catalog, extra?: { readonly uartRole?: UartRole; readonly hasPullups?: (board: string) => boolean }): WiringWarning[] {
  const out: WiringWarning[] = [];
  const parts = p.parts ?? [];
  // board → pin → who uses it (a part's signal, or a link's wire), and its need when a part's.
  const uses = new Map<string, Map<string, { who: string; need?: SignalNeed }[]>>();
  const claim = (board: string, pin: string, who: string, need?: SignalNeed) => {
    const pins = uses.get(board) ?? new Map<string, { who: string; need?: SignalNeed }[]>();
    pins.set(pin, [...(pins.get(pin) ?? []), { who, ...(need ? { need } : {}) }]);
    uses.set(board, pins);
  };
  const needsLogic = new Set<string>();

  for (const part of parts) {
    const module = cat.module(part.module);
    if (!module) {
      out.push({ kind: "unknownModule", part: part.id });
      continue;
    }
    const board = p.boards.includes(part.board) ? cat.board(part.board) : undefined;
    if (!board) {
      out.push({ kind: "partOffBoard", part: part.id });
      continue;
    }
    const mcu = cat.mcu(board.mcu);
    for (const signal of module.signals) {
      const pin = part.pins[signal.name];
      if (!pin) {
        out.push({ kind: "unwired", part: part.id, signal: signal.name });
        continue;
      }
      claim(board.id, pin, part.id, signal.needs);
      const fit = pinFits(board, mcu, pin, signal.needs);
      if (!usablePins(board).includes(pin)) out.push({ kind: "notAPin", part: part.id, signal: signal.name, pin });
      else if (fit === "no") out.push({ kind: "wrongPin", part: part.id, signal: signal.name, pin, need: signal.needs });
      else if (fit === "unknown") out.push({ kind: "unsure", part: part.id, signal: signal.name, pin, need: signal.needs });
      if (fit !== "no" && classifyPin(board, pin) === "avoid") out.push({ kind: "avoidPin", part: part.id, signal: signal.name, pin });
    }
    const address = addressOf(part, module);
    if (module.i2c && address !== undefined && !module.i2c.addresses.includes(address)) {
      out.push({ kind: "badAddress", part: part.id, address });
    }
    const logic = board.logicVolts;
    const opts = part.options ?? {};
    // Etapa 23.4: a load with its own supply is not fed from the board's logic rail: its supply range
    // says nothing about the board (the check is where its current comes from).
    const ownSupply = module.load?.supply === "separate";
    const chip = chipOf(part, module);
    if (chip) {
      if (logic === undefined) needsLogic.add(board.id);
      out.push(...chipFaults(part, chip, logic));
    } else if (module.drives !== undefined || module.supply || module.inputHigh) {
      if (logic === undefined) needsLogic.add(board.id);
      else {
        // A divider (or a level shifter) between the part and the pin brings its output down.
        if (module.drives !== undefined && module.drives > logic && !opts.divider) {
          out.push({ kind: "overVoltage", part: part.id, volts: module.drives, logic });
        }
        if (!ownSupply && module.supply && module.supply.min > logic) out.push({ kind: "supplyLow", part: part.id, min: module.supply.min, logic });
        if (!ownSupply && module.supply && module.supply.max < logic) out.push({ kind: "supplyHigh", part: part.id, max: module.supply.max, logic });
        const need = module.inputHigh ? Math.round(module.inputHigh.ratio * module.inputHigh.supply * 100) / 100 : 0;
        if (module.inputHigh && need > logic && !opts.levelShifter) out.push({ kind: "logicLow", part: part.id, need, logic });
      }
    }
    if (module.load?.supply === "separate") {
      const power = opts.power ?? "separate";
      if (power === "pin") out.push({ kind: "pinPower", part: part.id });
      else if (power === "board" && !module.load.perUnitMa) out.push({ kind: "boardPower", part: part.id });
      if (module.load.perUnitMa) {
        const leds = opts.leds ?? DEFAULT_LEDS;
        out.push({ kind: "stripCurrent", part: part.id, ma: leds * module.load.perUnitMa, leds, fromBoard: power !== "separate" });
      }
    }
  }

  for (const board of p.boards) out.push(...sourceChecks(parts.filter((x) => x.board === board), cat));

  p.links.forEach((link, index) => {
    (link.wires ?? []).forEach((wire, w) => {
      for (const [boardId, pin, end] of [
        [link.from, wire.from, "from"],
        [link.to, wire.to, "to"],
      ] as const) {
        const board = cat.board(boardId);
        if (!board || !pin) continue;
        if (!board.headers.some((h) => h.pins.includes(pin))) {
          out.push({ kind: "wireNotAPin", link: index, wire: w, board: boardId, pin });
        } else if (usablePins(board).includes(pin)) claim(boardId, pin, `link:${index}`, linkNeed(link.bus, w, end));
      }
    });
    if (link.bus === "uart" && extra?.uartRole) {
      (link.wires ?? []).forEach((wire, w) => {
        const a = wire.from ? extra.uartRole?.(link.from, wire.from) : null;
        const b = wire.to ? extra.uartRole?.(link.to, wire.to) : null;
        if (a && a === b) out.push({ kind: "uartSame", link: index, wire: w, role: a });
      });
    }
    if (!WIRED.has(link.bus) || link.from === link.to) return;
    const a = cat.board(link.from)?.logicVolts;
    const b = cat.board(link.to)?.logicVolts;
    if (a === undefined || b === undefined) {
      for (const [id, v] of [
        [link.from, a],
        [link.to, b],
      ] as const)
        if (v === undefined && cat.board(id)) needsLogic.add(id);
    } else if (a !== b) out.push({ kind: "levelShift", link: index, from: a, to: b });
  });

  for (const [board, pins] of uses) {
    for (const [pin, users] of pins) {
      const who = [...new Set(users.map((u) => u.who))];
      if (who.length < 2) continue;
      // Parts on one bus share its lines (SDA, SCL; MOSI, MISO, SCK): that is the point of the bus.
      const needs = new Set(users.map((u) => u.need));
      const [only] = needs;
      const sharedBus = needs.size === 1 && only !== undefined && SHARED_LINES.has(only);
      // Two chip selects on one pin: said as such, for it has its own fix (another free pin).
      if (needs.size === 1 && only === "spi-cs") out.push({ kind: "csShared", board, pin, parts: who });
      else if (!sharedBus) out.push({ kind: "pinTaken", board, pin, users: who });
    }
  }

  const byAddress = new Map<string, string[]>();
  for (const part of parts) {
    const module = cat.module(part.module);
    const address = addressOf(part, module);
    if (!module?.i2c || address === undefined) continue;
    const key = `${part.board}|${address}`;
    byAddress.set(key, [...(byAddress.get(key) ?? []), part.id]);
  }
  for (const [key, ids] of byAddress) {
    const [board = "", address = "0"] = key.split("|");
    if (ids.length > 1) out.push({ kind: "addressClash", board, address: Number(address), parts: ids });
  }

  if (extra?.hasPullups)
    for (const board of p.boards) {
      const i2c = parts.some((x) => x.board === board && cat.module(x.module)?.signals.some((sg) => sg.needs === "i2c-sda" && x.pins[sg.name]));
      if (i2c && !extra.hasPullups(board)) out.push({ kind: "i2cNoPullups", board });
    }
  for (const board of needsLogic) out.push({ kind: "logicUnknown", board });
  const rank: Record<Severity, number> = { error: 0, warn: 1, check: 2 };
  return out.map((w, i) => ({ w, i })).sort((x, y) => rank[severityOf(x.w)] - rank[severityOf(y.w)] || x.i - y.i).map((x) => x.w);
}

/** The current a load asks for at its worst, A (0: its module does not say). */
function ampsOf(part: Part, m: ModulePack): number {
  if (m.load?.perUnitMa) return ((part.options?.leds ?? DEFAULT_LEDS) * m.load.perUnitMa) / 1000;
  return (m.load?.peakMa ?? 0) / 1000;
}

/**
 * Línea T, T2c.2: a board's battery (and its regulator) against the loads each feeds: the volts with
 * the source full and nearly empty, the total current, the fuse and the motor's own rating. The common
 * GND is the netlist's: every source shares it.
 */
function sourceChecks(parts: readonly Part[], cat: Catalog): WiringWarning[] {
  const out: WiringWarning[] = [];
  const own = parts.flatMap((part) => {
    const m = cat.module(part.module);
    return m?.load?.supply === "separate" && (part.options?.power ?? "separate") === "separate" ? [{ part, m }] : [];
  });
  // The cells before a USB or a wireless source (P5).
  const sources = parts.filter((x) => cat.module(x.module)?.source !== undefined && !CONVERTERS[x.module]);
  const battery = sources.find((x) => cat.module(x.module)?.source?.cells !== undefined) ?? sources[0];
  const regulator = parts.find((x) => isFiveVolt(x.module));
  const onRegulator = regulator ? own.filter((l) => ON_REGULATOR.has(l.part.module)) : [];
  // The regulator is one of the battery's loads; without it, the battery feeds the motors only.
  const onBattery = own.filter((l) => l.m.load?.motor && !onRegulator.includes(l) && suits(battery?.module, l.part.module));
  if (!battery) for (const x of parts) if (CONVERTERS[x.module]) out.push({ kind: "regulatorAlone", part: x.id });
  for (const [source, loads] of [[battery, onBattery], [regulator, onRegulator]] as const) {
    const s = source && cat.module(source.module)?.source;
    if (!source || !s) continue;
    for (const { part, m } of loads) {
      const range = m.load?.motor ?? m.supply;
      if (!range) continue;
      const fit = sourceFit({ min: s.min ?? s.volts, nominal: s.volts, max: s.max }, range);
      if ((fit.level === "no" || fit.level === "warn") && fit.why !== "" && fit.why !== "forbidden" && fit.why !== "little-margin")
        out.push({ kind: "sourceVolts", part: part.id, source: source.id, why: fit.why, sure: fit.level === "no", from: s.min ?? s.volts, to: s.max, min: range.min, max: range.max });
      const rated = m.load?.motor?.rated;
      if (rated !== undefined && s.max > rated) out.push({ kind: "motorDuty", part: part.id, rated, max: s.max, duty: Math.floor(dutyLimit(rated, s.max) * 100) });
    }
    // What the regulator gives, it takes from the battery at a higher voltage (losses aside).
    const given = regulator && source === battery ? onRegulator.reduce((a, l) => a + ampsOf(l.part, l.m), 0) * ((cat.module(regulator.module)?.source?.volts ?? 5) / s.volts) : 0;
    const amps = Math.round((loads.reduce((a, l) => a + ampsOf(l.part, l.m), 0) + given) * 100) / 100;
    if (s.maxAmps !== undefined && amps > s.maxAmps) out.push({ kind: "sourceAmps", source: source.id, amps, max: s.maxAmps });
    const fuse = s.cells && s.maxAmps && amps > 0 ? fuseFor(amps, s.maxAmps) : null;
    if (fuse !== null) out.push({ kind: "fuse", source: source.id, amps, fuse });
  }
  return out;
}

/** A name for a part in code and text: its module id, numbered when the board has two. */
export function partNames(parts: readonly Part[]): ReadonlyMap<string, string> {
  const count = new Map<string, number>();
  const names = new Map<string, string>();
  for (const part of parts) {
    const n = (count.get(part.module) ?? 0) + 1;
    count.set(part.module, n);
    names.set(part.id, n === 1 ? part.module : `${part.module}-${n}`);
  }
  return names;
}

export const constant = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "_");

/**
 * The pin map of one board as the start of its program: Python constants with BCM numbers on a
 * Raspberry Pi, Arduino pin numbers on a board whose pins carry them (D13, A0), the bare GPIO
 * number on the ESP32-S3, and port plus bit on an STM32 Nucleo.
 */
export function pinMapCode(p: ProjectState, boardId: string, cat: Catalog): string {
  const board = cat.board(boardId);
  if (!board) return "";
  const linux = runsLinux(board);
  const comment = linux ? "#" : "//";
  const parts = (p.parts ?? []).filter((x) => x.board === boardId);
  const names = partNames(parts);
  const lines = [`${comment} ${board.display.short}: pin map from the FirmLab project`];
  for (const part of parts) {
    const module = cat.module(part.module);
    if (!module) continue;
    const base = constant(names.get(part.id) ?? part.module);
    for (const signal of module.signals) {
      const pin = part.pins[signal.name];
      if (!pin) continue;
      const name = `${base}_${constant(signal.name)}`;
      const label = board.pinLabels[pin] ?? pin;
      lines.push(...pinLine(name, pin, board.codeNames?.[pin] ?? label, linux, comment));
    }
    const address = addressOf(part, module);
    if (module.i2c && address !== undefined) {
      const hex = `0x${address.toString(16).toUpperCase().padStart(2, "0")}`;
      lines.push(linux ? `${base}_ADDR = ${hex}` : `#define ${base}_ADDR ${hex}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function pinLine(name: string, pin: string, label: string, linux: boolean, comment: string): string[] {
  const gpio = /^GPIO(\d+)$/.exec(pin);
  if (linux && gpio) return [`${name} = ${gpio[1]}  ${comment} ${pin} (${label})`];
  if (/^\d+$/.test(pin)) return [`#define ${name} ${pin}  ${comment} GPIO${pin}`];
  const arduino = /^([DA])(\d+)$/.exec(label);
  if (arduino) return [`#define ${name} ${arduino[1] === "D" ? arduino[2] : label}  ${comment} ${pin}`];
  const port = /^P([A-Z])(\d+)$/.exec(pin);
  if (port) {
    return [`#define ${name}_PORT GPIO${port[1]}  ${comment} ${pin} (${label})`, `#define ${name}_PIN ${port[2]}U`];
  }
  return [`${comment} ${name}: ${pin} (${label})`];
}

/** Where one board of the project can run in the browser's emulators, and which of its parts work there. */
export interface BoardSimulation {
  readonly board: string;
  readonly engine: string | null;
  readonly parts: readonly { readonly part: string; readonly simulated: boolean }[];
}

/**
 * Each board runs alone in its own emulator: no engine connects two boards yet, so a link is
 * never simulated. A part is simulated when its module lists the board's engine.
 */
export function simulationOf(p: ProjectState, cat: Catalog): BoardSimulation[] {
  return p.boards.map((id) => {
    const engine = cat.board(id)?.simulation.emulator?.engine ?? null;
    const parts = (p.parts ?? [])
      .filter((x) => x.board === id)
      .map((x) => {
        const engines: readonly string[] = cat.module(x.module)?.simulation.engines ?? [];
        return { part: x.id, simulated: engine !== null && engines.includes(engine) };
      });
    return { board: id, engine, parts };
  });
}

/** The project in plain text for the tutor: boards, links and their wires, parts and their pins. */
export function describeProject(name: string, p: ProjectState, cat: Catalog, warnings: readonly WiringWarning[]): string {
  const boardName = (id: string) => cat.board(id)?.display.short ?? id;
  const names = partNames(p.parts ?? []);
  const lines = [`Project "${name}". Boards: ${p.boards.map(boardName).join(", ") || "none"}.`];
  p.links.forEach((l) => {
    const wires = (l.wires ?? []).map((w) => `${w.from}→${w.to}`).join(", ");
    lines.push(`Link ${boardName(l.from)} → ${boardName(l.to)} over ${l.bus}${wires ? ` (wires ${wires})` : ""}.`);
  });
  for (const part of p.parts ?? []) {
    const module = cat.module(part.module);
    const pins = Object.entries(part.pins)
      .map(([s, pin]) => `${s}=${pin}`)
      .join(", ");
    const address = addressOf(part, module);
    const at = module?.i2c && address !== undefined ? `, I2C 0x${address.toString(16)}` : "";
    const chip = chipOf(part, module);
    lines.push(`Part ${names.get(part.id) ?? part.module} (${module?.name ?? part.module}${chip ? `, as a bare chip in ${chip.package}` : ""}) on ${boardName(part.board)}: ${pins || "not wired"}${at}.`);
  }
  if (warnings.length) lines.push(`Checks: ${warnings.map((w) => `${w.kind}${"pin" in w ? ` ${w.pin}` : ""}`).join("; ")}.`);
  // Etapa 16.6: the network, so the tutor knows the nodes, topics, ports and what the checks found.
  if (p.iot) {
    lines.push(describeIot(p.iot));
    const iotWarnings = checkIot(p.iot);
    if (iotWarnings.length) lines.push(`IoT checks: ${iotWarnings.map((w) => w.kind).join("; ")}.`);
  }
  return lines.join("\n");
}
