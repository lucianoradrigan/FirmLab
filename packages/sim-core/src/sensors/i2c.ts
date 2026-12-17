import { i2cPowerKey, type PowerLedger, type PowerSpan } from "../power.ts";
import { I2C_BYTE_BITS, I2C_START_ADDRESS_BITS, I2C_STOP_BITS, i2cBitsUs, type TimingContext, timingContext, type TimingMode } from "./timing.ts";

// Etapa 13.7: an I²C device as most sensors are: a bank of 8-bit registers behind a pointer.
// The controller writes the register address first, then data (written there, the pointer moving
// on) or, after a repeated start, reads (from the pointer, moving on). Any engine that can call
// these five methods (avr8js's TWI, a test) drives it.
//
// Etapa 18.3: with a timing context in "real" mode the device lives in time. begin() may answer
// NACK (false), as a chip does while it resets; a model schedules what happens later (a
// measurement that lands, a data-ready flag that comes back each period) and the scheduled
// actions run, in order, whenever the device is touched and their time has come. In "ideal"
// mode (the default, the behaviour before Etapa 18) everything happens at once and nothing NACKs.

export interface I2cDevice {
  /** 7-bit address. */
  readonly address: number;
  /** A start or repeated start addressed to this device: false is a NACK (Etapa 18.3). */
  begin(write: boolean): boolean | void;
  write(byte: number): void;
  read(): number;
  end(): void;
  /** Etapa 18.3: the bus hands its timing context to each device it attaches. */
  useTiming?(timing: TimingContext): void;
  /** Etapa 18.9: the model's name for the power meter, when it has a power model. */
  readonly powerModel?: string;
  /** Etapa 18.9: its power states from now on (power.ts); not called when there is no powerModel. */
  powerSpans?(): readonly PowerSpan[] | null;
}

interface Scheduled {
  readonly at: number;
  readonly run: (at: number) => void;
}

export class RegisterDevice implements I2cDevice {
  readonly address: number;
  private readonly regs = new Uint8Array(256);
  private pointer = 0;
  private fresh = false;
  private timing: TimingContext = timingContext();
  private nackUntil = Number.NEGATIVE_INFINITY;
  private readonly pending = new Map<string, Scheduled>();
  private settling = false;
  /** The sensor id whose measured steps this model uses (MEASURED_TIMING, timing/<chip>.json). */
  protected readonly timingName: string | null = null;

  /** Called after a byte is written to a register (a model reacts: a reset, a wake-up). */
  protected onWrite(_reg: number, _value: number): void {}
  /** Etapa 18.3: called after a register is read (a data-ready flag cleared on read). */
  protected onRead(_reg: number): void {}
  /**
   * Etapa 16.3: where the pointer goes after a byte. Most chips move on; a few keep a data port
   * in place (the BMI270's INIT_DATA takes its whole configuration file at one address).
   */
  protected nextPointer(reg: number): number {
    return (reg + 1) & 0xff;
  }

  constructor(address: number, initial: Readonly<Record<number, number>> = {}) {
    this.address = address;
    for (const [reg, value] of Object.entries(initial)) this.regs[Number(reg)] = value;
  }

  useTiming(timing: TimingContext): void {
    if (timing === this.timing) return;
    // Another clock (the microcontroller was reset, the device moved to a new bus): what was
    // pending is taken as done, since its times were on the old clock.
    const pending = [...this.pending.values()].sort((a, b) => a.at - b.at);
    this.pending.clear();
    for (const p of pending) p.run(p.at);
    this.nackUntil = Number.NEGATIVE_INFINITY;
    this.timing = timing;
  }

  /** Whether the measured times apply now ("real" mode). */
  protected get real(): boolean {
    return this.timing.mode === "real";
  }

  /** Simulated µs. */
  protected now(): number {
    return this.timing.clock.now();
  }

  /** How long a measured step lasts in µs, in real mode; undefined in ideal mode or when not measured. */
  protected stepUs(stepId: string): number | undefined {
    if (!this.real || !this.timingName) return undefined;
    return this.timing.duration(this.timingName, stepId);
  }

  /** The device NACKs its address for `us` from now (real mode only). */
  protected nackFor(us: number | undefined): void {
    if (us !== undefined && this.real) this.nackUntil = this.now() + us;
  }

  /**
   * Runs `run` once the clock reaches `at` (µs), under `key` (a new one replaces the old); at once
   * when `at` is undefined or has passed, and always at once in ideal mode.
   */
  protected scheduleAt(key: string, at: number | undefined, run: (at: number) => void): void {
    this.pending.delete(key);
    if (at === undefined || !this.real) {
      run(at ?? this.now());
      return;
    }
    // Queued even when its time has passed: settle() runs everything due in time order, without
    // recursion however long the device was left alone.
    this.pending.set(key, { at, run });
    if (!this.settling) this.settle();
  }

  protected cancel(key: string): void {
    this.pending.delete(key);
  }

  protected isPending(key: string): boolean {
    return this.pending.has(key);
  }

  /** Runs, in time order, the scheduled actions whose time has come (all of them in ideal mode). */
  protected settle(): void {
    if (this.settling) return;
    this.settling = true;
    try {
      const now = this.now();
      for (;;) {
        let next: [string, Scheduled] | null = null;
        for (const entry of this.pending) if ((!this.real || entry[1].at <= now) && (!next || entry[1].at < next[1].at)) next = entry;
        if (!next) return;
        this.pending.delete(next[0]);
        next[1].run(next[1].at);
      }
    } finally {
      this.settling = false;
    }
  }

  /**
   * The next time of a periodic event after `at`, skipping the periods that went by unobserved
   * (a device left alone for minutes does not replay each one).
   */
  protected nextPeriod(at: number, periodUs: number): number {
    const now = this.now();
    const next = at + periodUs;
    return next > now ? next : at + periodUs * (Math.floor((now - at) / periodUs) + 1);
  }

  begin(write: boolean): boolean {
    this.settle();
    if (this.real && this.now() < this.nackUntil) return false;
    this.fresh = write;
    return true;
  }

  write(byte: number): void {
    this.settle();
    if (this.fresh) {
      this.pointer = byte & 0xff;
      this.fresh = false;
      return;
    }
    const reg = this.pointer;
    this.regs[reg] = byte & 0xff;
    this.onWrite(reg, byte & 0xff);
    this.pointer = this.nextPointer(reg);
  }

  read(): number {
    this.settle();
    const reg = this.pointer;
    const value = this.regs[reg] ?? 0;
    this.pointer = this.nextPointer(reg);
    this.onRead(reg);
    return value;
  }

  end(): void {
    this.fresh = false;
  }

  /** What the firmware would read at a register (tests, and models setting their values). */
  peek(reg: number): number {
    this.settle();
    return this.regs[reg & 0xff] ?? 0;
  }

  protected poke(reg: number, value: number): void {
    this.regs[reg & 0xff] = value & 0xff;
  }

  /** A register's stored value, without running the scheduled actions (for the models themselves). */
  protected stored(reg: number): number {
    return this.regs[reg & 0xff] ?? 0;
  }

  /** A signed 16-bit value, high byte first (the usual sensor layout). */
  protected poke16(reg: number, value: number): void {
    const v = Math.max(-32768, Math.min(32767, Math.round(value))) & 0xffff;
    this.poke(reg, v >> 8);
    this.poke(reg + 1, v & 0xff);
  }
}

/** One I²C message as the bus saw it (Etapa 18.6: the transaction log). */
export interface I2cTransaction {
  /** Simulated time at its start, in µs. */
  readonly atUs: number;
  readonly address: number;
  readonly op: "write" | "read";
  /** The register: the first byte of a write; for a read, the last register written to that address. */
  readonly reg: number | null;
  readonly ack: boolean;
  readonly bytes: readonly number[];
}

export interface I2cBusOptions {
  readonly timing?: TimingContext;
  /** Bus speed in Hz (the controller's configuration); 100 kHz by default. */
  readonly hz?: number;
}

/** The devices on one bus, by address: the engine asks it who answers. */
export class I2cBus {
  private readonly devices = new Map<number, I2cDevice>();
  private current: I2cDevice | null = null;
  readonly timing: TimingContext;
  private hz: number;
  private message: { atUs: number; address: number; op: "write" | "read"; reg: number | null; ack: boolean; bytes: number[] } | null = null;
  private readonly lastReg = new Map<number, number>();
  private listener: ((t: I2cTransaction) => void) | null = null;
  private power: PowerLedger | null = null;

  constructor(options: I2cBusOptions = {}) {
    this.timing = options.timing ?? timingContext();
    this.hz = options.hz ?? 100_000;
  }

  /** Etapa 18.3: "real" (the measured times, transactions cost bus time) or "ideal" (everything at once). */
  get mode(): TimingMode {
    return this.timing.mode;
  }

  setMode(mode: TimingMode): void {
    this.timing.mode = mode;
  }

  setSpeed(hz: number): void {
    if (hz > 0) this.hz = hz;
  }

  get speed(): number {
    return this.hz;
  }

  /** Each message, once it ends (Etapa 18.6). */
  onTransaction(listener: ((t: I2cTransaction) => void) | null): void {
    this.listener = listener;
  }

  attach(device: I2cDevice): void {
    this.devices.set(device.address, device);
    device.useTiming?.(this.timing);
    this.track(device);
  }

  /**
   * Etapa 18.9: the run's power meter. Each device with a power model is counted in it, and it is
   * brought up to date before a device sees a byte (a write may change the device's state).
   */
  meter(ledger: PowerLedger | null): void {
    this.power = ledger;
    for (const device of this.devices.values()) this.track(device);
  }

  private track(device: I2cDevice): void {
    const model = device.powerModel;
    if (!this.power || !model || !device.powerSpans) return;
    this.power.track(i2cPowerKey(device.address), model, () => device.powerSpans?.() ?? null);
  }

  private cost(bits: number): void {
    if (this.timing.mode === "real") this.timing.clock.advance(i2cBitsUs(bits, this.hz));
  }

  private close(): void {
    const m = this.message;
    if (!m) return;
    this.message = null;
    if (m.op === "write" && m.bytes.length > 0) this.lastReg.set(m.address, m.bytes[0] ?? 0);
    const reg = m.op === "write" ? (m.bytes[0] ?? null) : (this.lastReg.get(m.address) ?? null);
    this.listener?.({ ...m, reg });
  }

  /** Whether a device answers (ACK) the address. */
  connect(address: number, write: boolean): boolean {
    this.close();
    const atUs = this.timing.clock.now();
    this.cost(I2C_START_ADDRESS_BITS);
    this.power?.advance();
    const device = this.devices.get(address) ?? null;
    const ack = device !== null && device.begin(write) !== false;
    this.current = ack ? device : null;
    this.message = { atUs, address, op: write ? "write" : "read", reg: null, ack, bytes: [] };
    return ack;
  }

  write(byte: number): boolean {
    if (!this.current) return false;
    this.cost(I2C_BYTE_BITS);
    this.power?.advance();
    this.current.write(byte);
    this.message?.bytes.push(byte & 0xff);
    return true;
  }

  read(): number {
    if (!this.current) return 0xff;
    this.cost(I2C_BYTE_BITS);
    const value = this.current.read();
    this.message?.bytes.push(value & 0xff);
    return value;
  }

  stop(): void {
    if (this.message) this.cost(I2C_STOP_BITS);
    this.close();
    this.current?.end();
    this.current = null;
  }
}
