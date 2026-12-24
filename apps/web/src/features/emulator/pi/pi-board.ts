import {
  applyI2cExtras,
  I2cBus,
  type I2cExtras,
  i2cModel,
  type I2cModelName,
  type I2cTransaction,
  Mcp3008,
  type RegisterDevice,
  setI2cValues,
  SimClock,
  timingContext,
  type TimingMode,
} from "@firmlab/sim-core/sensors";
import { ClockIo, createDevice, type DeviceModel, type DeviceState, type PinDevice } from "@firmlab/sim-core/parts";

// Etapa 14.3: what the Python program on the Raspberry Pi touches, on the JS side. Pure: the
// worker (pi-engine.ts) hands it to Pyodide as the `_firmlab` module; the tests call it directly.
// The sensors are sim-core's models, the same ones avr8js reads: nothing is modelled twice.

/** The Pi board's revision code for gpiozero's MockFactory (gpiozero/pins/pi.py: PiBoardInfo). */
export const PI_REVISION: Readonly<Record<string, string>> = {
  // New-style code: 4 GB, Sony, BCM2712, type 0x17 (5B), revision 0.
  "raspberry-pi-5": "c04170",
  // gpiozero's own Zero 2 W entry (pins/pi.py, PiBoardInfo for revision 902120).
  "raspberry-pi-zero-2w": "902120",
};

/** Línea T, T2d: the systems whose only link with the program is the I²C bus. Python has no clock cycles
 * to follow a pin's edges with, so the others stay with the Uno. */
export const PI_DEVICES: ReadonlySet<DeviceModel> = new Set(["pca-arm", "as5600"]);

export type PiPinReport =
  | { readonly kind: "digital"; readonly level: 0 | 1 }
  | { readonly kind: "pwm"; readonly hz: number; readonly duty: number };

export interface PiBoardEvents {
  pin(name: string, state: PiPinReport): void;
  /** Etapa 18.6: each I²C message on bus 1. */
  i2c?(transaction: I2cTransaction): void;
}

/**
 * Etapa 18.5: the Pi's simulated clock. Python's time.monotonic() reads it; it moves with the
 * program's sleeps (exactly what was asked), with each I²C transaction's bus time ("real" mode),
 * and with the wall-clock time Python spends computing between them, as a CPU would. So a loop
 * that polls a sensor until it is ready, or until a deadline, sees the chip's measured times.
 */
export class PiClock extends SimClock {
  private lastWall: number;
  private readonly wallMs: () => number;

  constructor(wallMs: () => number) {
    super();
    this.wallMs = wallMs;
    this.lastWall = wallMs();
  }

  /** The computing time since the last look counts as simulated time. */
  catchUp(): void {
    const wall = this.wallMs();
    this.advance((wall - this.lastWall) * 1000);
    this.lastWall = wall;
  }

  /** A sleep of `seconds` ended: exactly that much simulated time, whatever the wall clock did. */
  slept(seconds: number): void {
    this.lastWall = this.wallMs();
    this.advance(Math.max(0, seconds) * 1_000_000);
  }

  seconds(): number {
    this.catchUp();
    return this.now() / 1_000_000;
  }
}

export class PiBoard {
  readonly clock: PiClock;
  private readonly bus: I2cBus;
  private readonly sensors = new Map<number, RegisterDevice>();
  /** SPI0 CE0 (the RPI-22 lab's MCP3008); CE1 has nothing wired. */
  readonly adc = new Mcp3008(3.3);
  private queued: [string, 0 | 1][] = [];
  private lines: string[] = [];

  private readonly events: PiBoardEvents;
  private readonly systems = new Map<string, { io: ClockIo; device: PinDevice }>();

  constructor(events: PiBoardEvents, wallMs: () => number = () => performance.now()) {
    this.events = events;
    this.clock = new PiClock(wallMs);
    // "Real" timing by default (decision D6); the page says which before loading.
    this.bus = new I2cBus({ timing: timingContext({ mode: "real", clock: this.clock }) });
    this.bus.onTransaction((t) => this.events.i2c?.(t));
  }

  /** Etapa 18.5: the sensors' times, "real" (measured on the IM-V2) or "ideal" (at once). */
  setTimingMode(mode: TimingMode): void {
    this.bus.setMode(mode);
  }

  get timingMode(): TimingMode {
    return this.bus.mode;
  }

  /** From Python: an output pin changed. `value`: the level, or the PWM duty 0..1. */
  pin(name: string, kind: string, value: number, hz: number): void {
    if (kind === "pwm") this.events.pin(name, { kind: "pwm", hz, duty: Math.min(Math.max(value, 0), 1) });
    else this.events.pin(name, { kind: "digital", level: value > 0 ? 1 : 0 });
  }

  /** From the page: a button on a pin ("GPIO2"), or a voltage on the ADC ("CH0"…"CH7"). */
  setInput(pin: string, value: number): void {
    const ch = /^CH([0-7])$/.exec(pin);
    if (ch) {
      this.adc.setVolts(Number(ch[1]), value);
      return;
    }
    if (/^GPIO\d+$/.test(pin)) this.queued.push([pin, value > 0 ? 1 : 0]);
  }

  /** From Python, at each pause: the button changes since the last one, in order. */
  inputs(): [string, 0 | 1][] {
    const out = this.queued;
    this.queued = [];
    return out;
  }

  /** From the page: an I²C sensor model on bus 1, created on first use, with its values (and a sensor model's extras, Etapa 17.3). */
  setI2c(model: I2cModelName, address: number, values: Readonly<Record<string, number>>, extras: I2cExtras = {}): void {
    let device = this.sensors.get(address);
    if (!device) {
      device = i2cModel(model, address) ?? undefined;
      if (!device) return;
      this.sensors.set(address, device);
      this.bus.attach(device);
    }
    setI2cValues(device, values);
    applyI2cExtras(device, extras);
  }

  /** From the page: a system on the bus (an arm behind its PCA9685). False: this engine does not run it. */
  addDevice(id: string, model: DeviceModel, pins: Readonly<Record<string, string>>, options: Readonly<Record<string, number>> = {}): boolean {
    if (!PI_DEVICES.has(model) || this.systems.has(id)) return false;
    const io = new ClockIo();
    io.attach = (device) => this.bus.attach(device);
    const device = createDevice(model, pins, io, options);
    if (!device) return false;
    this.systems.set(id, { io, device });
    return true;
  }

  deviceInput(id: string, values: Readonly<Record<string, number>>): void {
    this.move();
    this.systems.get(id)?.device.input(values);
  }

  /** The systems' states that changed since the last time. */
  devices(): { readonly id: string; readonly state: DeviceState }[] {
    this.clock.catchUp();
    this.move();
    return [...this.systems].flatMap(([id, { device }]) => {
      const state = device.poll();
      return state ? [{ id, state }] : [];
    });
  }

  /** Brings the systems up to the simulated time. */
  private move(): void {
    for (const { io } of this.systems.values()) io.advance(Math.max(0, this.clock.now() / 1_000_000 - io.now() / io.hz));
  }

  /**
   * From Python: one combined transaction (write, then a repeated start and a read). Null when
   * no device acknowledges the address (smbus2 raises OSError 121, as on the Pi): in "real"
   * mode, a chip still resetting (Etapa 18.5).
   */
  i2c(address: number, write: readonly number[], readLength: number): number[] | null {
    this.clock.catchUp();
    this.move();
    if (write.length > 0 || readLength === 0) {
      if (!this.bus.connect(address, true)) {
        this.bus.stop();
        return null;
      }
      for (const byte of write) this.bus.write(byte);
    }
    const reply: number[] = [];
    if (readLength > 0) {
      if (!this.bus.connect(address, false)) {
        this.bus.stop();
        return null;
      }
      for (let i = 0; i < readLength; i++) reply.push(this.bus.read());
    }
    this.bus.stop();
    return reply;
  }

  /** From Python: a spidev transfer on SPI0 (CE0 the MCP3008; anything else reads zeros). */
  spi(bus: number, device: number, out: readonly number[]): number[] {
    if (bus === 0 && device === 0) return this.adc.transfer(out);
    return out.map(() => 0);
  }

  /** From the page: a line typed in the console (sys.stdin). */
  typed(text: string): void {
    this.lines.push(text);
  }

  /** From Python: the next typed line, or null while there is none. */
  readLine(): string | null {
    return this.lines.shift() ?? null;
  }
}
