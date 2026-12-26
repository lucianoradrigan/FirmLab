// Etapa 27.0: the devices of an emulated board, behind the device server's protocol (frames.ts).
// The same sim-core models as the WebAssembly engine and avr8js: each I²C operation reaches the
// bus at the time the emulator says, and the bus's log is the panel's transaction log.

import { ClockIo } from "../parts/clock-io.ts";
import { SdCard } from "../spi/sd-card.ts";
import { createDevice, type DeviceModel, type DeviceState, type PinDevice } from "../parts/devices.ts";
import { i2cModel, type I2cModelName, setI2cValues } from "../sensors/catalog.ts";
import { I2cBus, type I2cTransaction, type RegisterDevice } from "../sensors/i2c.ts";
import { applyI2cExtras, type I2cExtras } from "../sensors/model-binding.ts";
import type { SpiBusDevice } from "../spi/bus-device.ts";
import { type Clock, timingContext, type TimingMode } from "../sensors/timing.ts";
import { DEV_OP, DEV_PAYLOAD_MAX, DEV_STATUS, type DevReply, type DevRequest } from "./frames.ts";

/** The emulator's virtual clock, as the frames tell it: it only moves forward. */
export class FrameClock implements Clock {
  private us = 0;

  now(): number {
    return this.us;
  }

  /** The bus time is the emulator's to count: it is already in the next frame's time. */
  advance(): void {}

  set(us: number): void {
    if (us > this.us) this.us = us;
  }
}

export interface I2cBusWiring {
  /** The controller (I2C0 = 0); the frames' `bus`. */
  readonly port: number;
  /** The pins the devices hang from; null: whatever pins the firmware routes. */
  readonly sda: number | null;
  readonly scl: number | null;
  readonly devices: readonly { readonly model: I2cModelName; readonly address: number }[];
}

export interface SpiPart {
  /** The chip-select pin: selected while the controller's hardware CS on it, or the GPIO, is low. */
  readonly cs: number;
  /** A display's D/C pin (a GPIO the firmware drives). */
  readonly dc?: number;
  /** The GPIO the part's IRQ output reaches (the RC522's IRQ on GPIO13). */
  readonly irq?: number;
  /** C3.6: the IRQ line is told only once the part has been selected: until then the pin is the sketch's. */
  readonly irqOnceUsed?: boolean;
  readonly id: string;
  readonly device: SpiBusDevice;
}

export interface SpiWiring {
  /** The SPI controller (GPSPI2 = 2, GPSPI3 = 3). */
  readonly host: number;
  readonly devices: readonly SpiPart[];
}

export interface DeviceBoard {
  readonly i2c: readonly I2cBusWiring[];
  readonly spi?: readonly SpiWiring[];
  /** C3.3: the parts a page may put beside this board (parts/devices.ts), and its pins' names as numbers. */
  readonly parts?: { readonly models: ReadonlySet<DeviceModel>; readonly pin: (name: string) => number | null };
}

/** How often the emulator asks for the edges of a part, µs. */
const AHEAD_US = 5000;

/** One chip-select frame as the bus saw it (the panel's SPI log): its first bytes and how many. */
export interface SpiTransaction {
  readonly atUs: number;
  readonly host: number;
  readonly cs: number;
  readonly id: string | null;
  /** Bytes in the frame. */
  readonly count: number;
  /** The first SPI_LOG_BYTES of each direction. */
  readonly out: readonly number[];
  readonly in: readonly number[];
}

export const SPI_LOG_BYTES = 16;

interface OpenFrame {
  atUs: number;
  count: number;
  out: number[];
  in: number[];
}

export interface DeviceHostOptions {
  readonly mode?: TimingMode;
  /** With a seed, each measured step lasts a time drawn between its p10 and p90 (timing.ts). */
  readonly seed?: number;
  /** C3.5: the microSD as the last run left it (`cardContents`). */
  readonly card?: Uint8Array;
}

interface I2cPort {
  readonly wiring: I2cBusWiring;
  readonly bus: I2cBus;
  readonly sensors: Map<number, RegisterDevice>;
}

export class DeviceHost {
  readonly clock = new FrameClock();
  private readonly ports = new Map<number, I2cPort>();
  private readonly spi = new Map<number, SpiWiring>();
  /** Per SPI host: the pins its hardware chip-selects hold low now. */
  private readonly selected = new Map<number, Set<number>>();
  /** The board's GPIO output levels and enables (bit per pin), as the emulator reports them. */
  private gpioOut = 0n;
  private gpioEnable = 0n;
  /** The levels last told to the emulator, per IRQ pin. */
  private readonly irqLevels = new Map<number, number>();
  /** The parts selected at least once in this run. */
  private readonly used = new Set<SpiPart>();
  /** The parts selected now, and the frame each one is in. */
  private readonly active = new Map<SpiPart, OpenFrame>();
  private i2cListener: ((t: I2cTransaction & { port: number }) => void) | null = null;
  private spiListener: ((t: SpiTransaction) => void) | null = null;
  private mode: TimingMode;
  /** C3.3: the parts on the board's pins and bus, each on a clock that follows the emulator's. */
  private readonly parts = new Map<string, { io: ClockIo; device: PinDevice; pins: readonly (readonly [name: string, pin: number])[] }>();
  private readonly allowed: DeviceBoard["parts"];
  /** C3.4: the pins the board's PWM drives, whatever its GPIO registers say. */
  private readonly pwmPins = new Set<number>();
  /** The edges the parts put on the board's pins since the last `time`, and those pins. */
  private edges: { atUs: number; pin: number; level: 0 | 1 }[] = [];
  private driving = false;
  /** P6: the voltages the parts put on the analog inputs, as last told. */
  private readonly analog = new Map<number, number>();
  private voltsListener: ((pin: number, millivolts: number) => void) | null = null;
  private card: { readonly id: string; readonly device: SdCard } | null = null;
  private readonly kept: Uint8Array | undefined;

  /** `board` may be built on the host's clock, for parts that keep their own time (the RC522). */
  constructor(boardOrFactory: DeviceBoard | ((clock: Clock) => DeviceBoard), options: DeviceHostOptions = {}) {
    const board = typeof boardOrFactory === "function" ? boardOrFactory(this.clock) : boardOrFactory;
    this.mode = options.mode ?? "real";
    this.allowed = board.parts;
    this.kept = options.card;
    for (const wiring of board.i2c) {
      const bus = new I2cBus({ timing: timingContext({ mode: this.mode, clock: this.clock, ...(options.seed === undefined ? {} : { seed: options.seed }) }) });
      const port: I2cPort = { wiring, bus, sensors: new Map() };
      bus.onTransaction((t) => this.i2cListener?.({ ...t, port: wiring.port }));
      this.ports.set(wiring.port, port);
      for (const d of wiring.devices) this.attach(wiring.port, d.model, d.address);
    }
    for (const s of board.spi ?? []) this.spi.set(s.host, s);
  }

  onI2c(listener: ((t: I2cTransaction & { port: number }) => void) | null): void {
    this.i2cListener = listener;
  }

  onSpi(listener: ((t: SpiTransaction) => void) | null): void {
    this.spiListener = listener;
  }

  /** P6: a part's voltage on an analog input; only the emulator knows how to put it there. */
  onVolts(listener: ((pin: number, millivolts: number) => void) | null): void {
    this.voltsListener = listener;
  }

  setMode(mode: TimingMode): void {
    this.mode = mode;
    for (const p of this.ports.values()) p.bus.setMode(mode);
  }

  /**
   * The bus the page's `i2c` messages mean (they carry no port): the board's first, I2C0 on the
   * ESP32 boards and I2C1 on the NUCLEO (Etapa 27B).
   */
  defaultI2cPort(): number {
    return this.ports.keys().next().value ?? 0;
  }

  /** A sensor on a port's bus (attached the first time), as the protocol's `i2c` message asks. */
  attach(port: number, model: I2cModelName, address: number): RegisterDevice | null {
    const p = this.ports.get(port);
    if (!p) return null;
    const known = p.sensors.get(address);
    if (known) return known;
    const device = i2cModel(model, address);
    if (!device) return null;
    p.sensors.set(address, device);
    p.bus.attach(device);
    return device;
  }

  /** The values the student sets (sliders, a sensor model), as in the WebAssembly engine. */
  setValues(port: number, model: I2cModelName, address: number, values: Readonly<Record<string, number>>, extras: I2cExtras = {}): boolean {
    const device = this.attach(port, model, address);
    if (!device) return false;
    setI2cValues(device, values);
    applyI2cExtras(device, extras);
    return true;
  }

  sensor(port: number, address: number): RegisterDevice | null {
    return this.ports.get(port)?.sensors.get(address) ?? null;
  }

  spiDevice(id: string): SpiBusDevice | null {
    for (const s of this.spi.values()) for (const d of s.devices) if (d.id === id) return d.device;
    return null;
  }

  /**
   * C3.3: a part beside the board, as the protocol's `device` message asks: a PCA9685 with its arm on the
   * I²C bus, a stepper driver on three pins. It sees each edge at the time the emulator gives it. False:
   * this board has no such part, or a pin that is not its own.
   */
  addPart(id: string, model: DeviceModel, names: Readonly<Record<string, string>>, options: Readonly<Record<string, number>> = {}): boolean {
    if (!this.allowed?.models.has(model)) return false;
    if (model === "sd-card") return this.insertCard(id, this.allowed.pin(names["CS"] ?? ""), options["host"] ?? 2);
    const pins: [string, number][] = [];
    for (const name of new Set(Object.values(names))) {
      const pin = this.allowed.pin(name);
      if (pin === null) return false;
      pins.push([name, pin]);
    }
    const io = new ClockIo();
    const bus = this.ports.get(this.defaultI2cPort())?.bus;
    if (bus) io.attach = (d) => bus.attach(d);
    io.drive = (name, level) => {
      const pin = pins.find((p) => p[0] === name)?.[1];
      if (pin === undefined) return;
      this.driving = true;
      this.edges.push({ atUs: io.now() / (io.hz / 1e6), pin, level });
    };
    io.volts = (name, volts) => {
      const pin = pins.find((p) => p[0] === name)?.[1];
      const mv = Math.round(Math.max(0, Math.min(3.3, volts)) * 1000);
      if (pin === undefined || this.analog.get(pin) === mv) return;
      this.analog.set(pin, mv);
      this.voltsListener?.(pin, mv);
    };
    this.follow(io);
    for (const [name, pin] of pins) if (this.driven(pin)) io.set(name, this.level(pin) ? 1 : 0);
    const device = createDevice(model, names, io, options);
    if (!device) return false;
    this.parts.set(id, { io, device, pins });
    return true;
  }

  /** C3.5: a microSD's socket on an SPI host, in the place of what the board has on that chip-select. */
  private insertCard(id: string, cs: number | null, host: number): boolean {
    const wiring = this.spi.get(host);
    if (cs === null || !wiring || this.card) return false;
    this.card = { id, device: new SdCard(this.kept) };
    this.spi.set(host, { host, devices: [...wiring.devices.filter((d) => d.cs !== cs), { cs, id, device: this.card.device }] });
    this.updateSelection();
    return true;
  }

  /** The card's blocks and how many times one was written, to keep them for the next run; null: no card. */
  cardContents(): { readonly writes: number; readonly contents: () => Uint8Array } | null {
    const card = this.card?.device;
    return card ? { writes: card.writes, contents: () => card.contents() } : null;
  }

  /** The parts whose state changed since the last call. */
  partStates(): { id: string; state: DeviceState }[] {
    const all: readonly (readonly [string, { poll(): DeviceState | null }])[] = [
      ...[...this.parts].map(([id, p]) => [id, p.device] as const),
      ...(this.card ? [[this.card.id, this.card.device] as const] : []),
    ];
    return all.flatMap(([id, device]) => {
      const state = device.poll();
      return state ? [{ id, state }] : [];
    });
  }

  private follow(io: ClockIo): void {
    const ahead = this.clock.now() * (io.hz / 1e6) - io.now();
    if (ahead > 0) io.advance(ahead / io.hz);
  }

  /** The page's control of a part (protocol device-input): a card on the reader, a channel's volts. */
  deviceInput(id: string, values: Readonly<Record<string, number>>): boolean {
    const part = this.parts.get(id);
    if (part) {
      part.device.input(values);
      return true;
    }
    const device = this.spiDevice(id);
    if (!device?.input) return false;
    device.input(values);
    return true;
  }

  /** Every SPI part, for the server to read the displays from. */
  spiParts(): SpiPart[] {
    return [...this.spi.values()].flatMap((s) => [...s.devices]);
  }

  private level(pin: number): number {
    return Number((this.gpioOut >> BigInt(pin)) & 1n);
  }

  private driven(pin: number): boolean {
    return ((this.gpioEnable >> BigInt(pin)) & 1n) === 1n;
  }

  /** Selected: a hardware chip-select on its pin is active, or the pin is a GPIO output held low. */
  private isSelected(host: number, part: SpiPart): boolean {
    if (this.selected.get(host)?.has(part.cs)) return true;
    return this.driven(part.cs) && this.level(part.cs) === 0;
  }

  /** Calls select/deselect on the parts whose chip-select changed, and closes their log frames. */
  private updateSelection(): void {
    for (const [host, wiring] of this.spi) {
      for (const part of wiring.devices) {
        const now = this.isSelected(host, part);
        const was = this.active.has(part);
        if (now && !was) {
          this.used.add(part);
          this.active.set(part, { atUs: this.clock.now(), count: 0, out: [], in: [] });
          part.device.select();
        } else if (!now && was) {
          const frame = this.active.get(part);
          this.active.delete(part);
          part.device.deselect();
          if (frame && frame.count > 0)
            this.spiListener?.({ atUs: frame.atUs, host, cs: part.cs, id: part.id, count: frame.count, out: frame.out, in: frame.in });
        }
      }
    }
  }

  handle(req: DevRequest): DevReply {
    const reply = this.dispatch(req);
    // A posted transfer gets no reply: its IRQ changes wait for the next one.
    if (req.op === DEV_OP.spiPost) return reply;
    const pins = this.irqChanges();
    return pins.length ? { ...reply, pins } : reply;
  }

  /** The IRQ lines that changed since the last reply (each reply carries them to the emulator). */
  private irqChanges(): [number, number][] {
    const out: [number, number][] = [];
    for (const part of this.spiParts()) {
      if (part.irq === undefined || !part.device.irq || (part.irqOnceUsed && !this.used.has(part))) continue;
      const level = part.device.irq();
      if (this.irqLevels.get(part.irq) !== level) {
        this.irqLevels.set(part.irq, level);
        out.push([part.irq, level]);
      }
    }
    return out;
  }

  private dispatch(req: DevRequest): DevReply {
    this.clock.set(req.atUs);
    for (const { io } of this.parts.values()) this.follow(io);
    const p = req.payload;
    switch (req.op) {
      case DEV_OP.hello:
        return { status: DEV_STATUS.ok };
      case DEV_OP.time:
        return { status: DEV_STATUS.ok, payload: this.plan() };
      case DEV_OP.pwm: {
        const pin = p[0] ?? 0xff;
        const u32 = (i: number) => ((p[i] ?? 0) | ((p[i + 1] ?? 0) << 8) | ((p[i + 2] ?? 0) << 16) | ((p[i + 3] ?? 0) << 24)) >>> 0;
        const [period, high] = [u32(2), u32(6)];
        const on = p[1] === 1 && period > 0;
        if (on) this.pwmPins.add(pin);
        else this.pwmPins.delete(pin);
        for (const { io, pins } of this.parts.values())
          for (const [name, n] of pins)
            if (n === pin) {
              if (on) io.pwm(name, 1e9 / period, high / period);
              else io.set(name, this.driven(pin) ? (this.level(pin) ? 1 : 0) : null);
            }
        return { status: DEV_STATUS.ok };
      }
      case DEV_OP.i2cStart: {
        const port = this.ports.get(req.bus);
        if (!port || !this.routed(port.wiring, p[2] ?? 0xff, p[3] ?? 0xff)) {
          // Nothing on those pins: the address goes out and no one answers. Logged like a NACK.
          this.i2cListener?.({ atUs: this.clock.now(), address: (p[0] ?? 0) & 0x7f, op: p[1] ? "read" : "write", reg: null, ack: false, bytes: [], port: req.bus });
          return { status: DEV_STATUS.nack };
        }
        return { status: port.bus.connect((p[0] ?? 0) & 0x7f, (p[1] ?? 0) === 0) ? DEV_STATUS.ok : DEV_STATUS.nack };
      }
      case DEV_OP.i2cWrite: {
        const port = this.ports.get(req.bus);
        let taken = 0;
        for (const byte of p) {
          if (!port || !port.bus.write(byte)) return { status: DEV_STATUS.nack, payload: [taken] };
          taken++;
        }
        return { status: DEV_STATUS.ok, payload: [taken] };
      }
      case DEV_OP.i2cRead: {
        const port = this.ports.get(req.bus);
        const out: number[] = [];
        for (let i = 0; i < (p[0] ?? 0); i++) out.push(port ? port.bus.read() & 0xff : 0xff);
        return { status: DEV_STATUS.ok, payload: out };
      }
      case DEV_OP.i2cStop:
        this.ports.get(req.bus)?.bus.stop();
        return { status: DEV_STATUS.ok };
      case DEV_OP.spiCs: {
        const set = this.selected.get(req.bus) ?? new Set<number>();
        this.selected.set(req.bus, set);
        const pin = p[2] ?? 0xff;
        if ((p[1] ?? 1) === 0) set.add(pin);
        else set.delete(pin);
        this.updateSelection();
        return { status: DEV_STATUS.ok, payload: [this.postedMask()] };
      }
      case DEV_OP.gpio: {
        let out = 0n;
        let en = 0n;
        for (let i = 7; i >= 0; i--) {
          out = (out << 8n) | BigInt(p[i] ?? 0);
          en = (en << 8n) | BigInt(p[8 + i] ?? 0);
        }
        this.gpioOut = out;
        this.gpioEnable = en;
        for (const { io, pins } of this.parts.values())
          for (const [name, pin] of pins) if (!this.pwmPins.has(pin)) io.set(name, this.driven(pin) ? (this.level(pin) ? 1 : 0) : null);
        this.updateSelection();
        return { status: DEV_STATUS.ok, payload: [this.postedMask()] };
      }
      case DEV_OP.spiXfer:
        return { status: DEV_STATUS.ok, payload: this.transfer(req.bus, Array.from(p)) };
      case DEV_OP.spiPost:
        this.transfer(req.bus, Array.from(p));
        return { status: DEV_STATUS.ok };
      default:
        return { status: DEV_STATUS.unknown };
    }
  }

  /**
   * What a part drives (an encoder's A and B) has to reach the pin at its own time, and a trip per edge
   * costs about 1 ms. So the edges of the last `AHEAD_US` go together, each that much later than it was:
   * a delay of the shaft against the program, always the same.
   */
  private plan(): Uint8Array {
    if (!this.driving) return new Uint8Array(0);
    const max = Math.floor((DEV_PAYLOAD_MAX - 4) / 6);
    const now = this.edges.splice(0, max);
    const bytes = new DataView(new ArrayBuffer(4 + 6 * now.length));
    bytes.setUint32(0, AHEAD_US * 1000, true);
    now.forEach((e, i) => {
      bytes.setUint32(4 + 6 * i, Math.max(0, Math.round((e.atUs + AHEAD_US - this.clock.now()) * 1000)), true);
      bytes.setUint8(8 + 6 * i, e.pin);
      bytes.setUint8(9 + 6 * i, e.level);
    });
    return new Uint8Array(bytes.buffer);
  }

  private routed(wiring: I2cBusWiring, sda: number, scl: number): boolean {
    return (wiring.sda === null || wiring.sda === sda) && (wiring.scl === null || wiring.scl === scl);
  }

  /**
   * Bit h set when SPI host h has parts selected and all of them are write-only: the emulator then
   * posts that host's transfers without waiting for MISO (frames.ts, spiPost).
   */
  private postedMask(): number {
    let mask = 0;
    for (const [host, wiring] of this.spi) {
      const selected = wiring.devices.filter((part) => this.active.has(part));
      if (selected.length > 0 && selected.every((part) => part.device.writeOnly === true)) mask |= 1 << host;
    }
    return mask;
  }

  /** Every selected part sees the bytes; MISO is the AND of their outputs (idle high). */
  private transfer(host: number, out: number[]): number[] {
    const wiring = this.spi.get(host);
    let reply = out.map(() => 0xff);
    let heard = false;
    for (const part of wiring?.devices ?? []) {
      const frame = this.active.get(part);
      if (!frame) continue;
      heard = true;
      const answer = part.device.exchange(out, { dc: part.dc === undefined ? null : this.level(part.dc) });
      reply = reply.map((b, i) => b & (answer[i] ?? 0xff));
      frame.count += out.length;
      if (frame.out.length < SPI_LOG_BYTES) frame.out.push(...out.slice(0, SPI_LOG_BYTES - frame.out.length));
      if (frame.in.length < SPI_LOG_BYTES) frame.in.push(...answer.slice(0, SPI_LOG_BYTES - frame.in.length));
    }
    if (!heard && out.length > 0) this.spiListener?.({ atUs: this.clock.now(), host, cs: 0xff, id: null, count: out.length, out: out.slice(0, SPI_LOG_BYTES), in: reply.slice(0, SPI_LOG_BYTES) });
    return reply;
  }
}
