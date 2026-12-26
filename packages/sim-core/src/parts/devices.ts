// Etapa 23.2: the parts that must answer the program inside a few clock cycles (an HC-SR04's echo,
// a keypad's columns while a row is scanned, a WS2812 strip's pulses) run inside the engine, next
// to the CPU. The engine gives them this view of its pins; the page talks to them by id over the
// emulator protocol (device, device-input) and gets their state back (device).
import type { I2cDevice } from "../sensors/i2c.ts";
import type { SpiBusDevice } from "../spi/bus-device.ts";
import { pcaArm } from "../systems/arm.ts";
import { balancer } from "../systems/balancer.ts";
import { batteryPack } from "../systems/battery-pack.ts";
import { busServos } from "../systems/bus-servo.ts";
import { cncAxis } from "../systems/cnc.ts";
import { encoderMotor } from "../systems/encoder-motor.ts";
import { escMotor } from "../systems/esc.ts";
import { linearActuator } from "../systems/linear.ts";
import { magnetShaft } from "../systems/magnet.ts";
import { mosfetLoad } from "../systems/mosfet.ts";
import { rover } from "../systems/rover.ts";
import { stepDirMotor } from "../systems/step-dir.ts";
import { thermalPlate } from "../systems/thermal.ts";
import { CATALOG_DEVICE_NAMES, CATALOG_DEVICES, type CatalogDevice, isCatalogDevice } from "./catalog.ts";
import { echoFor } from "./hc-sr04.ts";
import { type Key, KEYPAD_KEYS, keypadColumns } from "./keypad.ts";
import { ownChip } from "./own-chip.ts";
import { StepperRotor } from "./stepper.ts";
import { applyFrame, type Rgb, type Ws2812Problem, Ws2812Decoder } from "./ws2812.ts";

/** Línea P, P3: a part on the engine's SPI pins, with the pins of its select and, on a display, its D/C. */
export interface SpiPart {
  readonly cs: string;
  readonly dc?: string;
  readonly device: SpiBusDevice;
}

export interface PinIo {
  /** The engine's clock: cycles per second, and the cycle now. */
  readonly hz: number;
  now(): number;
  /** The level the program drives on a pin (null: an input); `fn` on every change, with its cycle. */
  watch(pin: string, fn: (level: 0 | 1 | null, cycle: number) => void): void;
  level(pin: string): 0 | 1 | null;
  /** An input level from the outside. */
  drive(pin: string, level: 0 | 1): void;
  /** Línea T, T2c: a voltage on an analog input, where the engine has them. */
  volts?(pin: string, volts: number): void;
  /** Línea T, T2d: a device on the engine's I²C bus, where it has one. */
  attach?(device: I2cDevice): void;
  /** Línea P, P3: a part on the engine's SPI pins, where it has them. */
  spi?(part: SpiPart): void;
  /** `fn` at an absolute cycle. */
  at(cycle: number, fn: () => void): void;
}

const BASE_MODELS = ["hc-sr04", "keypad", "ws2812", "stepper", "encoder-motor", "step-dir", "mosfet-load", "linear-actuator", "thermal-plate", "battery-pack", "esc", "pca-arm", "rover", "cnc-axis", "as5600", "bus-servos", "foc-motor", "balancer", "sd-card", "own-chip"] as const;
export type DeviceModel = (typeof BASE_MODELS)[number] | CatalogDevice;
export const DEVICE_MODELS: readonly DeviceModel[] = [...BASE_MODELS, ...CATALOG_DEVICE_NAMES];

/** What a device reports to the page: numbers, words, flags, or a list of numbers (colours). */
export type DeviceState = Readonly<Record<string, number | string | boolean | readonly number[]>>;

export interface PinDevice {
  /** The page's control: a distance, a key (its index in KEYPAD_KEYS, or -1 for none). */
  input(values: Readonly<Record<string, number>>): void;
  /** Its state when it changed since the last call, else null. */
  poll(): DeviceState | null;
}

/** A device for the model on `pins` (signal name → engine pin), or null if a pin is missing. */
export function createDevice(model: DeviceModel, pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>> = {}): PinDevice | null {
  if (isCatalogDevice(model)) return CATALOG_DEVICES[model](pins, io, options);
  if (model === "own-chip") return ownChip(pins, io, options);
  if (model === "sd-card") return null; // on the SPI bus: only the device server has one (devices/host.ts)
  if (model === "hc-sr04") return pins["TRIG"] && pins["ECHO"] ? hcsr04(pins["TRIG"], pins["ECHO"], io) : null;
  if (model === "keypad") {
    const rows = [1, 2, 3, 4].map((i) => pins[`R${i}`]);
    const cols = [1, 2, 3, 4].map((i) => pins[`C${i}`]);
    return rows.every(Boolean) && cols.every(Boolean) ? keypad(rows as string[], cols as string[], io) : null;
  }
  if (model === "encoder-motor") return encoderMotor(pins, io, options);
  if (model === "step-dir") return stepDirMotor(pins, io, options);
  if (model === "mosfet-load") return mosfetLoad(pins, io, options);
  if (model === "linear-actuator") return linearActuator(pins, io, options);
  if (model === "thermal-plate") return thermalPlate(pins, io, options);
  if (model === "battery-pack") return batteryPack(pins, io, options);
  if (model === "esc") return escMotor(pins, io, options);
  if (model === "pca-arm") return pcaArm(io);
  if (model === "rover") return rover(pins, io, options);
  if (model === "cnc-axis") return cncAxis(pins, io, options);
  if (model === "as5600") return magnetShaft(io, options);
  if (model === "balancer") return balancer(pins, io, options);
  if (model === "bus-servos") return busServos(pins, io);
  if (model === "stepper") {
    const coils = [1, 2, 3, 4].map((i) => pins[`IN${i}`]);
    return coils.every(Boolean) ? stepper(coils as string[], io) : null;
  }
  return pins["DIN"] ? ws2812(pins["DIN"], io, Math.max(1, Math.min(144, Math.round(options["leds"] ?? 8)))) : null;
}

function hcsr04(trig: string, echo: string, io: PinIo): PinDevice {
  let distanceCm = 100;
  let riseAt: number | null = null;
  let busyUntil = 0;
  let last: { us: number; cm: number; outOfRange: boolean; trigUs: number } | null = null;
  let short = 0;
  let changed = true;
  io.drive(echo, 0);
  io.watch(trig, (level, cycle) => {
    if (level === 1) riseAt = cycle;
    else if (level === 0 && riseAt !== null) {
      const trigUs = ((cycle - riseAt) / io.hz) * 1e6;
      riseAt = null;
      if (cycle < busyUntil) return;
      const pulse = echoFor(trigUs, distanceCm);
      if (!pulse) {
        short++;
        changed = true;
        return;
      }
      const cyc = (us: number) => cycle + Math.round((us / 1e6) * io.hz);
      busyUntil = cyc(pulse.fallUs);
      io.at(cyc(pulse.riseUs), () => io.drive(echo, 1));
      io.at(busyUntil, () => io.drive(echo, 0));
      last = { us: pulse.fallUs - pulse.riseUs, cm: pulse.cm, outOfRange: pulse.outOfRange, trigUs: Math.round(trigUs * 10) / 10 };
      changed = true;
    }
  });
  return {
    input(values) {
      if (typeof values["cm"] === "number" && Number.isFinite(values["cm"])) distanceCm = values["cm"];
    },
    poll(): DeviceState | null {
      if (!changed) return null;
      changed = false;
      return last
        ? { echoUs: last.us, cm: last.cm, outOfRange: last.outOfRange, trigUs: last.trigUs, shortTriggers: short }
        : { shortTriggers: short };
    },
  };
}

function keypad(rows: readonly string[], cols: readonly string[], io: PinIo): PinDevice {
  const keys = KEYPAD_KEYS.flat() as Key[];
  let pressed: Key | null = null;
  let scans = 0;
  let changed = true;
  const update = () => {
    const levels = keypadColumns(rows.map((r) => io.level(r)), pressed);
    cols.forEach((c, i) => io.drive(c, levels[i] ?? 1));
  };
  for (const r of rows)
    io.watch(r, (level) => {
      if (level === 0) scans++;
      update();
    });
  update();
  return {
    input(values) {
      const i = values["key"];
      const next = typeof i === "number" && i >= 0 ? (keys[i] ?? null) : null;
      if (next !== pressed) {
        pressed = next;
        changed = true;
        update();
      }
    },
    poll() {
      // The scan count tells the page the program is scanning; reported about once per poll.
      if (!changed && scans === 0) return null;
      const out = { pressed: pressed ?? "", scanning: scans > 0 };
      changed = false;
      scans = 0;
      return out;
    },
  };
}

/**
 * Línea T, T2b.4: the program writes the four pins one after another, a few microseconds apart; the
 * rotor only follows what stays. A change counts from the moment the four have been still this long.
 */
const SETTLE_US = 100;

function stepper(coils: readonly string[], io: PinIo): PinDevice {
  const rotor = new StepperRotor();
  const ms = (cycle: number) => (cycle / io.hz) * 1000;
  let powered = true;
  let token = 0;
  let last = "";
  const now = () => (powered ? coils.reduce((bits, pin, i) => bits | (io.level(pin) === 1 ? 1 << i : 0), 0) : 0);
  const changed = (cycle: number) => {
    const mine = ++token;
    io.at(cycle + Math.round((SETTLE_US / 1e6) * io.hz), () => {
      if (mine === token) rotor.set(now(), ms(cycle));
    });
  };
  for (const pin of coils) io.watch(pin, (_level, cycle) => changed(cycle));
  return {
    input(values) {
      // Its supply: without it the coils pull nowhere, whatever the pins say.
      if (typeof values["power"] !== "number") return;
      const on = values["power"] !== 0;
      if (on === powered) return;
      powered = on;
      changed(io.now());
    },
    poll() {
      const s = rotor.at(ms(io.now()));
      const key = JSON.stringify(s);
      if (key === last) return null;
      last = key;
      return { half: s.half, lost: s.lost, coils: s.coils, problem: s.problem, rate: s.rate };
    },
  };
}

function ws2812(din: string, io: PinIo, count: number): PinDevice {
  let strip: Rgb[] = Array.from({ length: count }, () => ({ r: 0, g: 0, b: 0 }));
  let problems: readonly Ws2812Problem[] = [];
  let frames = 0;
  let changed = true;
  const ns = (cycle: number) => (cycle / io.hz) * 1e9;
  const decoder = new Ws2812Decoder((frame) => {
    strip = applyFrame(strip, frame);
    problems = frame.problems;
    frames++;
    changed = true;
  });
  io.watch(din, (level, cycle) => decoder.edge(level === 1 ? 1 : 0, ns(cycle)));
  return {
    input() {},
    poll() {
      decoder.idle(ns(io.now()));
      if (!changed) return null;
      changed = false;
      const first = problems[0];
      return {
        colors: strip.flatMap((c) => [c.r, c.g, c.b]),
        frames,
        problem: first ? first.kind : "",
        problemNs: first && "ns" in first ? first.ns : first && "bits" in first ? first.bits : 0,
      };
    },
  };
}
