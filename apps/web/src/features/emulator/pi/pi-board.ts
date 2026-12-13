import { applyI2cExtras, I2cBus, type I2cExtras, i2cModel, type I2cModelName, Mcp3008, type RegisterDevice, setI2cValues } from "@firmlab/sim-core/sensors";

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

export type PiPinReport =
  | { readonly kind: "digital"; readonly level: 0 | 1 }
  | { readonly kind: "pwm"; readonly hz: number; readonly duty: number };

export interface PiBoardEvents {
  pin(name: string, state: PiPinReport): void;
}

export class PiBoard {
  private readonly bus = new I2cBus();
  private readonly sensors = new Map<number, RegisterDevice>();
  /** SPI0 CE0 (the RPI-22 lab's MCP3008); CE1 has nothing wired. */
  readonly adc = new Mcp3008(3.3);
  private queued: [string, 0 | 1][] = [];
  private lines: string[] = [];

  private readonly events: PiBoardEvents;

  constructor(events: PiBoardEvents) {
    this.events = events;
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

  /**
   * From Python: one combined transaction (write, then a repeated start and a read). Null when
   * no device acknowledges the address (smbus2 raises OSError, as on the Pi).
   */
  i2c(address: number, write: readonly number[], readLength: number): number[] | null {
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
