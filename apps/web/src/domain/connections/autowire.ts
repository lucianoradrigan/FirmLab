import type { ModulePack } from "@firmlab/pack-schema/module";
import { classifyPin } from "../board";
import type { Part, ProjectState } from "../integration";
import { addressOf, type Catalog, linkNeed, pinFits, type SignalNeed, usablePins } from "../project-wiring";
import { busPinSet, busPins } from "./buses";

// Etapa 26.2: connecting a part in one step. A part on I²C joins the board's bus (the same SDA and
// SCL as the parts already on it, else the board's documented pins) with an address nobody else
// on that bus answers; SPI shares MOSI, MISO and SCK and takes a chip select of its own; a plain
// GPIO, PWM or ADC signal takes a free pin that can do it, leaving the bus pins and the pins to
// avoid for last. And for each signal, every pin of the board with a reason: why it is the one,
// why it also works, or why not. Pure.

/** Lines of a bus that parts share. */
const SHARED: ReadonlySet<SignalNeed> = new Set(["i2c-sda", "i2c-scl", "spi-mosi", "spi-miso", "spi-sck"]);

export type ChoiceReason =
  /** The board's documented pin for this bus line. */
  | { readonly kind: "busDefault" }
  /** Already this bus line for other parts: joining is the point of a bus. */
  | { readonly kind: "shared"; readonly with: readonly string[] }
  /** Free and able to do it. */
  | { readonly kind: "free" }
  /** Free, but one of the board's bus pins: better kept for a bus. */
  | { readonly kind: "busPin" }
  /** It works but the board says to avoid it (boot strap, console, reset, flash). */
  | { readonly kind: "avoid"; readonly note?: string }
  /** The MCU pack does not say whether the pin can do it. */
  | { readonly kind: "unsure" }
  /** Another part or a link already uses it. */
  | { readonly kind: "taken"; readonly by: readonly string[] }
  /** The pin cannot do it (no I²C, no ADC…). */
  | { readonly kind: "cannot" };

export type ChoiceLevel = "best" | "ok" | "avoid" | "no";
export interface PinChoice {
  readonly pin: string;
  readonly level: ChoiceLevel;
  readonly reason: ChoiceReason;
}

/** Who uses each pin of a board, but `skip` (the part being wired): part ids and their need, links as `link:<i>`. */
function usersOf(p: ProjectState, board: string, cat: Catalog, skip?: string): Map<string, { who: string; need?: SignalNeed }[]> {
  const out = new Map<string, { who: string; need?: SignalNeed }[]>();
  for (const part of p.parts ?? []) {
    if (part.board !== board || part.id === skip) continue;
    const mod = cat.module(part.module);
    for (const s of mod?.signals ?? []) {
      const pin = part.pins[s.name];
      if (pin) out.set(pin, [...(out.get(pin) ?? []), { who: part.id, need: s.needs }]);
    }
  }
  p.links.forEach((l, i) => {
    (l.wires ?? []).forEach((w, k) => {
      // Etapa 26.3: a link's I²C or SPI line is the bus's line: a part can share it.
      const at = (end: "from" | "to") => {
        const need = linkNeed(l.bus, k, end);
        return { who: `link:${i}`, ...(need ? { need } : {}) };
      };
      if (l.from === board && w.from) out.set(w.from, [...(out.get(w.from) ?? []), at("from")]);
      if (l.to === board && w.to) out.set(w.to, [...(out.get(w.to) ?? []), at("to")]);
    });
  });
  return out;
}

/** Every usable pin of the board for one signal of a part, best first, each with its reason. */
export function pinChoices(p: ProjectState, cat: Catalog, boardId: string, partId: string | undefined, need: SignalNeed, pinNote?: (board: string, pin: string) => string | undefined): PinChoice[] {
  const board = cat.board(boardId);
  if (!board) return [];
  const mcu = cat.mcu(board.mcu);
  const buses = busPins(board, cat);
  const reserved = busPinSet(buses);
  const users = usersOf(p, boardId, cat, partId);
  const defaults: Partial<Record<SignalNeed, readonly string[]>> = {
    "i2c-sda": buses.i2c ? [buses.i2c.sda] : [],
    "i2c-scl": buses.i2c ? [buses.i2c.scl] : [],
    "spi-mosi": buses.spi ? [buses.spi.mosi] : [],
    "spi-miso": buses.spi ? [buses.spi.miso] : [],
    "spi-sck": buses.spi ? [buses.spi.sck] : [],
    "spi-cs": buses.spi?.cs ?? [],
    "uart-tx": buses.uart ? [buses.uart.tx] : [],
    "uart-rx": buses.uart ? [buses.uart.rx] : [],
  };
  const rank: Record<ChoiceLevel, number> = { best: 0, ok: 1, avoid: 2, no: 3 };
  const out = usablePins(board).map((pin, order): PinChoice & { order: number } => {
    const here = users.get(pin) ?? [];
    const isDefault = defaults[need]?.includes(pin) ?? false;
    if (here.length) {
      const sameLine = SHARED.has(need) && here.every((u) => u.need === need);
      if (sameLine) return { pin, order, level: "best", reason: { kind: "shared", with: [...new Set(here.map((u) => u.who))] } };
      return { pin, order, level: "no", reason: { kind: "taken", by: [...new Set(here.map((u) => u.who))] } };
    }
    const fit = pinFits(board, mcu, pin, need);
    if (fit === "no") return { pin, order, level: "no", reason: { kind: "cannot" } };
    // The kit's own bus pin first, even on a pin the chip asks to avoid (IM-V2: GPIO42, a JTAG pin,
    // is the sensors' SDA by the board's design).
    if (isDefault) return { pin, order, level: "best", reason: { kind: "busDefault" } };
    if (classifyPin(board, pin) === "avoid") return { pin, order, level: "avoid", reason: { kind: "avoid", ...(pinNote?.(boardId, pin) ? { note: pinNote(boardId, pin) } : {}) } };
    if (fit === "unknown") return { pin, order, level: "avoid", reason: { kind: "unsure" } };
    // A plain signal on a bus pin works, but takes that bus away.
    if (reserved.has(pin)) return { pin, order, level: "ok", reason: { kind: "busPin" } };
    return { pin, order, level: "ok", reason: { kind: "free" } };
  });
  // Inside a level, a free pin before one of a bus (an LED must not take the I²C's SDA).
  const late = (c: PinChoice) => (c.reason.kind === "busPin" ? 1 : 0);
  return out.sort((a, b) => rank[a.level] - rank[b.level] || late(a) - late(b) || a.order - b.order).map(({ order: _, ...c }) => c);
}

/** What connecting a part changes: its pins, and its I²C address when the usual one is taken. */
export interface Connection {
  readonly pins: Record<string, string>;
  readonly address?: number;
  /** Signals no pin could take. */
  readonly missing: readonly string[];
}

/**
 * Connect a part to its board: every signal to the best pin for it (pinChoices), each pin once
 * except the shared bus lines; an I²C part gets the first of its addresses nobody on that bus uses.
 */
export function connectPart(p: ProjectState, cat: Catalog, part: Part): Connection {
  const mod = cat.module(part.module);
  const pins: Record<string, string> = {};
  const missing: string[] = [];
  if (!mod) return { pins, missing };
  // Pins taken while connecting this part (a module with two GPIO signals must not get one pin twice).
  const mine = new Set<string>();
  const state = (): ProjectState => ({ ...p, parts: [...(p.parts ?? []).filter((x) => x.id !== part.id), { ...part, pins }] });
  for (const s of mod.signals) {
    const choice = pinChoices(state(), cat, part.board, part.id, s.needs).find((c) => (c.level === "best" || c.level === "ok") && !mine.has(c.pin));
    if (choice) {
      pins[s.name] = choice.pin;
      mine.add(choice.pin);
    } else missing.push(s.name);
  }
  const address = freeAddress(p, cat, part, mod);
  return { pins, missing, ...(address !== undefined && address !== addressOf(part, mod) ? { address } : {}) };
}

/** The part's address, or the next one it can strap to when another part on the board uses it. */
export function freeAddress(p: ProjectState, cat: Catalog, part: Part, mod: ModulePack): number | undefined {
  if (!mod.i2c) return undefined;
  const taken = new Set(
    (p.parts ?? [])
      .filter((x) => x.board === part.board && x.id !== part.id)
      .map((x) => addressOf(x, cat.module(x.module)))
      .filter((a): a is number => a !== undefined),
  );
  const want = addressOf(part, mod);
  if (want !== undefined && !taken.has(want)) return want;
  return mod.i2c.addresses.find((a) => !taken.has(a)) ?? want;
}

/** The bus a part goes on, for the "Connected to …" line: the first of its signals' buses. */
export function partBus(mod: ModulePack | undefined): "i2c" | "spi" | "uart" | "gpio" {
  const needs = mod?.signals.map((s) => s.needs) ?? [];
  if (needs.some((n) => n.startsWith("i2c"))) return "i2c";
  if (needs.some((n) => n.startsWith("spi"))) return "spi";
  if (needs.some((n) => n.startsWith("uart"))) return "uart";
  return "gpio";
}

/**
 * Etapa 26.2: ready-made starts. Each adds one part, connected, with the options that make it
 * right: an LED with its resistor worked out, a button with its pull-up.
 */
export const TEMPLATES = [
  { id: "i2c-sensor", module: "bme688" },
  { id: "spi-display", module: "st7789" },
  { id: "button-pullup", module: "button", options: { pullup: "internal" as const } },
  { id: "led-resistor", module: "led" },
  { id: "uart-boards", module: null },
] as const;
export type TemplateId = (typeof TEMPLATES)[number]["id"];

/** A UART link's wires between two boards, crossed: each TX to the other's RX, never TX to TX. */
export function uartWires(cat: Catalog, from: string, to: string): { from: string; to: string }[] | null {
  const a = cat.board(from);
  const b = cat.board(to);
  const ua = a ? busPins(a, cat).uart : undefined;
  const ub = b ? busPins(b, cat).uart : undefined;
  if (!ua || !ub) return null;
  return [
    { from: ua.tx, to: ub.rx },
    { from: ua.rx, to: ub.tx },
  ];
}

/** Whether a pin is a TX or an RX of its board, as its MCU pack or the bus defaults say. */
export function uartRole(cat: Catalog, boardId: string, pin: string): "tx" | "rx" | null {
  const board = cat.board(boardId);
  if (!board) return null;
  const u = busPins(board, cat).uart;
  if (u?.tx === pin) return "tx";
  if (u?.rx === pin) return "rx";
  const mcu = cat.mcu(board.mcu);
  // A pin of a matrix MCU (ESP32-S3) can be either: only the defaults say which.
  if (mcu?.gpioMatrix?.kinds.includes("uart")) return null;
  const tx = pinFits(board, mcu, pin, "uart-tx") === "yes";
  const rx = pinFits(board, mcu, pin, "uart-rx") === "yes";
  return tx && !rx ? "tx" : rx && !tx ? "rx" : null;
}
