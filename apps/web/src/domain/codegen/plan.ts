import type { ModulePack } from "@firmlab/pack-schema/module";
import type { Framework } from "@firmlab/pack-schema/variants";
import { type Board, runsLinux } from "../board";
import type { Part, ProjectState } from "../integration";
import type { IotLink, IotNode } from "../iot";
import { addressOf, type Catalog, partNames } from "../project-wiring";
import { CODE_MODELS, type CodeModel } from "./part-code";

// Etapa 20.4: what the code generator needs to know about one board of a project, read once from
// the project (boards, parts, pins, links, IoT) and the packs. The wiring is the only source of
// the pins: change a wire and the generated code changes. Pure: no React, no storage.

/** The toolchain a board's generated project is written for. */
export type Family = "esp-idf" | "stm32-hal" | "arduino" | "python";

/**
 * Etapa 22: the frameworks the generator can write for a board, its own first. The ESP32-S3 and
 * the NUCLEO also take an Arduino core (Arduino-ESP32, STM32duino), written by the Arduino writer.
 */
export function codegenFrameworks(board: Board): readonly Framework[] {
  if (board.mcu === "esp32s3" && !runsLinux(board)) return ["esp32-idf", "esp32-arduino"];
  if (board.mcu === "stm32g474") return ["stm32-hal", "stm32-arduino"];
  return [];
}

export function familyOf(board: Board, framework?: Framework): Family | null {
  if (framework && codegenFrameworks(board).includes(framework) && framework.endsWith("-arduino")) return "arduino";
  if (runsLinux(board)) return "python";
  if (board.mcu === "esp32s3") return "esp-idf";
  if (board.mcu === "stm32g474") return "stm32-hal";
  if (board.mcu === "atmega328p") return "arduino";
  return null;
}

/** A header pin as each toolchain names it. */
export interface PinRef {
  /** The pin as the project stores it ("8", "GPIO42", "PD2", "PA5"). */
  readonly id: string;
  /** What the board prints next to it ("D2", "A0", "SDA"). */
  readonly label: string;
  /** ESP32-S3 GPIO number, Raspberry Pi BCM number. */
  readonly gpio?: number;
  /** Arduino pin name: "2", "13", "A0". */
  readonly arduino?: string;
  /** STM32 port letter and bit. */
  readonly port?: string;
  readonly bit?: number;
  /** STM32: the ADC1 channel of the pin, from the MCU pack. */
  readonly adc1?: number;
}

export function pinRef(board: Board, pin: string): PinRef {
  const label = board.codeNames?.[pin] ?? board.pinLabels[pin] ?? pin;
  const gpio = /^(?:GPIO)?(\d+)$/.exec(pin);
  if (gpio && (runsLinux(board) || board.mcu === "esp32s3")) return { id: pin, label, gpio: Number(gpio[1]) };
  const arduino = /^([DA])(\d+)$/.exec(label);
  if (board.mcu === "atmega328p" && arduino) return { id: pin, label, arduino: arduino[1] === "D" ? arduino[2] ?? "" : label };
  const port = /^P([A-K])(\d+)$/.exec(pin);
  if (port) return { id: pin, label, port: port[1] ?? "A", bit: Number(port[2]) };
  return { id: pin, label };
}

/** How the generated code drives a part. */
/** "part" (Etapa 23.4): a part with code of its own (part-code.ts): a servo, a motor, a strip… */
export type PartRole = "out" | "in" | "adc" | "pwm" | "i2c" | "part" | "other";

/** Sensors with a driver in the block library: C for ESP-IDF and the Uno, Python for the Pi. */
export const C_DRIVERS: Readonly<Record<string, string>> = { bme688: "bme688", bmi270: "bmi270", bmm350: "bmm350", fxl6408: "fxl6408" };
export const PY_DRIVERS: Readonly<Record<string, string>> = { bme688: "bme688-smbus" };
/** The identity register of the other I²C parts: a read that proves the wiring and the address. */
export const ID_REGISTER: Readonly<Record<string, { readonly reg: number; readonly value: number }>> = {
  bme688: { reg: 0xd0, value: 0x61 },
  bme280: { reg: 0xd0, value: 0x60 },
  bmi270: { reg: 0x00, value: 0x24 },
  bmm350: { reg: 0x00, value: 0x33 },
  fxl6408: { reg: 0x01, value: 0xa2 },
  mpu6050: { reg: 0x75, value: 0x68 },
};

export interface PartPlan {
  readonly id: string;
  /** For code: "led", "led_2", "bme688". */
  readonly name: string;
  /** For people: "LED", "BME688 environmental sensor". */
  readonly title: string;
  readonly module: string;
  readonly role: PartRole;
  /** With role "part": which code it gets. */
  readonly model?: CodeModel;
  /** Signal name → its pin. */
  readonly pins: Readonly<Record<string, PinRef>>;
  readonly address?: number;
}

export interface MqttOut {
  readonly node: string;
  readonly topic: string;
  readonly qos: 0 | 1;
  readonly retain: boolean;
  readonly format: IotLink["format"];
  readonly intervalMs: number;
}

export interface MqttIn {
  readonly node: string;
  readonly filter: string;
  readonly from: readonly string[];
}

/** Etapa 21.5: an LED on the board itself, which the generated code can use without wiring. */
export interface LedPlan {
  readonly label: string;
  readonly pin: PinRef;
  readonly activeLow: boolean;
  readonly color?: string;
}

export interface BoardPlan {
  readonly board: Board;
  readonly family: Family;
  readonly parts: readonly PartPlan[];
  /** The board's own LEDs (from its kit): the IM-V2's RGB LED is three, active low. */
  readonly leds: readonly LedPlan[];
  /** The I²C bus of the board's parts (they share it), when any part is on I²C. */
  readonly i2c?: { readonly sda: PinRef; readonly scl: PinRef };
  /** The board's IoT nodes (two ESP32-S3 in the network are two nodes of one board kind). */
  readonly nodes: readonly IotNode[];
  /** What its sensor nodes publish over MQTT, and what its gateway nodes subscribe to. */
  readonly publish: readonly MqttOut[];
  readonly subscribe: readonly MqttIn[];
  /** IoT links of this board the generator does not write yet (UDP, TCP, BLE). */
  readonly otherLinks: readonly IotLink[];
  /** How often the loop runs, in ms: the fastest IoT link of the board, else once a second. */
  readonly periodMs: number;
}

const ident = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "part";

const codeModel = (module: ModulePack): CodeModel | undefined =>
  CODE_MODELS.find((m) => m === module.simulation.part);

function roleOf(module: ModulePack): PartRole {
  if (codeModel(module)) return "part";
  const needs = new Set(module.signals.map((s) => s.needs));
  if (needs.has("i2c-sda") || needs.has("i2c-scl")) return "i2c";
  if (needs.has("adc")) return "adc";
  if (needs.has("pwm")) return "pwm";
  if (needs.size === 1 && needs.has("gpio-out")) return "out";
  if (needs.size === 1 && needs.has("gpio-in")) return "in";
  return "other";
}

export function planBoard(
  p: ProjectState,
  boardId: string,
  cat: Catalog,
  text: (module: ModulePack) => string,
  framework?: Framework,
): BoardPlan | null {
  const board = cat.board(boardId);
  if (!board) return null;
  const family = familyOf(board, framework);
  if (!family) return null;
  const mine: Part[] = (p.parts ?? []).filter((x) => x.board === boardId);
  const names = partNames(mine);
  const parts: PartPlan[] = [];
  for (const part of mine) {
    const module = cat.module(part.module);
    if (!module || module.source) continue; // a battery holder is not programmed
    const pins: Record<string, PinRef> = {};
    for (const s of module.signals) {
      const pin = part.pins[s.name];
      if (!pin) continue;
      const ref = pinRef(board, pin);
      const adc = /ADC1_IN(\d+)/.exec(cat.mcu(board.mcu)?.pins.find((x) => x.name === pin)?.functions.join(" ") ?? "");
      pins[s.name] = adc ? { ...ref, adc1: Number(adc[1]) } : ref;
    }
    const address = addressOf(part, module);
    parts.push({
      id: part.id,
      name: ident(names.get(part.id) ?? part.module),
      title: text(module),
      module: part.module,
      role: roleOf(module),
      ...(codeModel(module) ? { model: codeModel(module) } : {}),
      pins,
      ...(module.i2c && address !== undefined ? { address } : {}),
    });
  }
  const i2cPart = parts.find((x) => x.role === "i2c");
  const sda = i2cPart && Object.entries(i2cPart.pins).find(([s]) => /SDA/i.test(s))?.[1];
  const scl = i2cPart && Object.entries(i2cPart.pins).find(([s]) => /SCL/i.test(s))?.[1];

  const iot = p.iot;
  const nodes = (iot?.nodes ?? []).filter((n) => n.board === boardId);
  const ids = new Set(nodes.map((n) => n.id));
  const nodeName = (id: string) => iot?.nodes.find((n) => n.id === id)?.name ?? id;
  const links = (iot?.links ?? []).filter((l) => ids.has(l.from) || ids.has(l.to));
  const publish: MqttOut[] = links
    .filter((l) => l.protocol === "mqtt" && ids.has(l.from))
    .map((l) => ({
      node: nodeName(l.from),
      topic: l.topic ?? `firmlab/${nodeName(l.from)}/telemetria`,
      qos: l.qos ?? 0,
      retain: l.retain ?? false,
      format: l.format,
      intervalMs: l.intervalMs,
    }));
  const subs = new Map<string, MqttIn>();
  for (const l of links.filter((x) => x.protocol === "mqtt" && ids.has(x.to))) {
    const filter = l.filter ?? l.topic ?? "firmlab/+/telemetria";
    const key = `${l.to}|${filter}`;
    const prev = subs.get(key);
    subs.set(key, { node: nodeName(l.to), filter, from: [...(prev?.from ?? []), nodeName(l.from)] });
  }
  const otherLinks = links.filter((l) => l.protocol !== "mqtt");
  const intervals = links.map((l) => l.intervalMs).filter((x) => x > 0);
  // A board LED whose pin the project wires to a part is the part's, not the board's.
  const wired = new Set(mine.flatMap((x) => Object.values(x.pins)));
  const leds: LedPlan[] = (cat.onboardLeds?.(boardId) ?? [])
    .filter((l) => !wired.has(l.pin))
    .map((l) => ({ label: l.label, pin: pinRef(board, l.pin), activeLow: l.activeLow, ...(l.color ? { color: l.color } : {}) }));
  return {
    board,
    family,
    parts,
    leds,
    ...(sda && scl ? { i2c: { sda, scl } } : {}),
    nodes,
    publish,
    subscribe: [...subs.values()],
    otherLinks,
    periodMs: intervals.length ? Math.min(...intervals) : 1000,
  };
}

/** A C string literal (or a Python one: the same escapes). */
export const quote = (s: string): string => JSON.stringify(s);

export const hex = (n: number): string => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/** "BME688" style for constants. */
export const upper = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
