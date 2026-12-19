// Etapa 27.0: the devices of an emulated board, behind the device server's protocol (frames.ts).
// The same sim-core models as the WebAssembly engine and avr8js: each I²C operation reaches the
// bus at the time the emulator says, and the bus's log is the panel's transaction log.

import { i2cModel, type I2cModelName, setI2cValues } from "../sensors/catalog.ts";
import { I2cBus, type I2cTransaction, type RegisterDevice } from "../sensors/i2c.ts";
import { applyI2cExtras, type I2cExtras } from "../sensors/model-binding.ts";
import type { SpiDevice } from "../sensors/spi.ts";
import { type Clock, timingContext, type TimingMode } from "../sensors/timing.ts";
import { DEV_OP, DEV_STATUS, type DevReply, type DevRequest } from "./frames.ts";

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

export interface SpiWiring {
  /** The SPI controller (GPSPI2 = 2). */
  readonly host: number;
  /** The device behind each chip-select pin. */
  readonly devices: readonly { readonly cs: number; readonly id: string; readonly device: SpiDevice }[];
}

export interface DeviceBoard {
  readonly i2c: readonly I2cBusWiring[];
  readonly spi?: readonly SpiWiring[];
}

/** One SPI transfer as the bus saw it (the panel's SPI log). */
export interface SpiTransaction {
  readonly atUs: number;
  readonly host: number;
  readonly cs: number;
  readonly id: string | null;
  readonly out: readonly number[];
  readonly in: readonly number[];
}

export interface DeviceHostOptions {
  readonly mode?: TimingMode;
  /** With a seed, each measured step lasts a time drawn between its p10 and p90 (timing.ts). */
  readonly seed?: number;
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
  /** Per SPI host: the chip-select pins held low now. */
  private readonly selected = new Map<number, Set<number>>();
  private i2cListener: ((t: I2cTransaction & { port: number }) => void) | null = null;
  private spiListener: ((t: SpiTransaction) => void) | null = null;
  private mode: TimingMode;

  constructor(board: DeviceBoard, options: DeviceHostOptions = {}) {
    this.mode = options.mode ?? "real";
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

  setMode(mode: TimingMode): void {
    this.mode = mode;
    for (const p of this.ports.values()) p.bus.setMode(mode);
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

  spiDevice(id: string): SpiDevice | null {
    for (const s of this.spi.values()) for (const d of s.devices) if (d.id === id) return d.device;
    return null;
  }

  handle(req: DevRequest): DevReply {
    this.clock.set(req.atUs);
    const p = req.payload;
    switch (req.op) {
      case DEV_OP.hello:
      case DEV_OP.time:
        return { status: DEV_STATUS.ok };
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
        return { status: DEV_STATUS.ok };
      }
      case DEV_OP.spiXfer:
        return { status: DEV_STATUS.ok, payload: this.transfer(req.bus, Array.from(p)) };
      default:
        return { status: DEV_STATUS.unknown };
    }
  }

  private routed(wiring: I2cBusWiring, sda: number, scl: number): boolean {
    return (wiring.sda === null || wiring.sda === sda) && (wiring.scl === null || wiring.scl === scl);
  }

  /** Every device whose chip-select is low sees the bytes; MISO is the AND of their outputs (idle high). */
  private transfer(host: number, out: number[]): number[] {
    const wiring = this.spi.get(host);
    const selected = this.selected.get(host) ?? new Set<number>();
    let reply = out.map(() => 0xff);
    let id: string | null = null;
    let cs = 0xff;
    for (const d of wiring?.devices ?? []) {
      if (!selected.has(d.cs)) continue;
      const answer = d.device.transfer(out);
      reply = reply.map((b, i) => b & (answer[i] ?? 0xff));
      id = d.id;
      cs = d.cs;
    }
    this.spiListener?.({ atUs: this.clock.now(), host, cs, id, out, in: reply });
    return reply;
  }
}
