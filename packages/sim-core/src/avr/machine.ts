// An ATmega328P at 16 MHz (the Arduino Uno R3) on avr8js (MIT, github.com/wokwi/avr8js): CPU,
// ports B/C/D, USART0, Timer0/1/2, the ADC, the TWI (I²C, Etapa 13.7: the sensor models of
// ../sensors on its bus) and the clock prescaler. Pure: no timers, no
// workers, so the tests run the real firmware in Node. worker.ts paces it in real time.
//
// Etapa 18.9: SLEEP sleeps (avr8js runs it as a NOP). With SMCR's SE bit set the CPU stops until
// an interrupt: in idle (and ADC noise reduction) the timers go on, so millis() wakes it each
// 1.024 ms; in power-down, power-save and the standby modes the synchronous clocks stop too, so
// only the watchdog (avr8js's, now wired) or an external or pin-change interrupt wake it, and
// millis() does not count the time asleep, as on the chip. The power meter (../power.ts) counts
// the CPU's time in each mode and the sensors' on the TWI bus.
//
// Pins are named as the MCU pack names them (PB5, PD2, PC0). What the outside sees of a pin is
// measured from its edges, the way a logic analyser would: over each window of WINDOW_MS, a pin
// that rose at least twice is PWM (duty from its time high, frequency from the median period
// between rising edges); otherwise it is its digital level. So PWM is reported the same whether
// a timer or the code toggles the pin.
//
// Línea T, T0.4: a level is reported with the time of its edge, and a pulse shorter than the window
// (which starts and ends it at the same level) as its two edges: at most two events more per pin and
// window. The edges of a PWM are not reported one by one.
//
// Etapa 23.2: the duty is measured over whole periods (from the first rise of the window to the
// last), so a 50 Hz servo pulse reads the same in every 50 ms window. And the parts that must
// answer inside a few cycles (an HC-SR04, a keypad, a WS2812 strip: ../parts/devices.ts) see the
// pins through pinIo(): every change with its cycle, inputs, and events at a given cycle.
import {
  AVRADC,
  AVRClock,
  AVRIOPort,
  AVRTimer,
  AVRSPI,
  AVRTWI,
  AVRUSART,
  AVRWatchdog,
  adcConfig,
  avrInstruction,
  CPU,
  clockConfig,
  PinState as AvrPinState,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  type TWIEventHandler,
  twiConfig,
  usart0Config,
  watchdogConfig,
} from "avr8js";
import { PowerLedger } from "../power.ts";
import { type I2cDevice, I2cBus, type I2cTransaction } from "../sensors/i2c.ts";
import { ExternalClock, timingContext, type TimingMode } from "../sensors/timing.ts";
import type { PinIo, SpiPart } from "../parts/devices.ts";
import type { PinState } from "../types.ts";

export const CLOCK_HZ = 16_000_000;

/**
 * What this emulator was tried on, each with its own lab firmware (machine.test.ts); the same as
 * the Arduino Uno R3 kit says (packs/boards/arduino-uno-r3/board.json, checked by the test).
 */
export const AVR8JS_PERIPHERALS = {
  gpio: "ok",
  usart0: "ok",
  "timer-pwm": "ok",
  adc: "ok",
  twi: "ok",
  // Línea P, P3: as a master, with the catalogue's SPI parts on its bus (catalog-show.test.ts)
  spi: "partial",
  eeprom: "missing",
  watchdog: "ok",
} as const;

/** SMCR (0x53): SE is bit 0, SM2:0 bits 3:1 (datasheet 10.11.1). */
const SMCR = 0x53;
const SLEEP_OPCODE = 0x9588;
const SLEEP_MODES: Readonly<Record<number, string>> = { 0: "idle", 1: "adc-noise", 2: "power-down", 3: "power-save", 6: "standby", 7: "ext-standby" };
const sleepModeOf = (smcr: number): string => SLEEP_MODES[(smcr >> 1) & 0x07] ?? "reserved";

// avr8js keeps these private in its types; the machine reaches them to stop the clocks in a deep
// sleep (machine.test.ts checks it against the real firmware).
interface ClockEntry {
  cycles: number;
  callback: () => void;
  next: ClockEntry | null;
}
interface CpuClockQueue {
  nextClockEvent: ClockEntry | null;
}
interface TimerCycles {
  lastCycle: number;
}
const WINDOW_MS = 50;
const WINDOW_CYCLES = (CLOCK_HZ / 1000) * WINDOW_MS;
// The crystal (PB6, PB7) and the reset pin (PC6) never carry the program's signals.
const PORTS = [
  { letter: "B", config: portBConfig, pins: [0, 1, 2, 3, 4, 5] },
  { letter: "C", config: portCConfig, pins: [0, 1, 2, 3, 4, 5] },
  { letter: "D", config: portDConfig, pins: [0, 1, 2, 3, 4, 5, 6, 7] },
] as const;

interface Trace {
  level: 0 | 1;
  since: number;
  high: number;
  rises: number[];
  /** `high` at each rise: the time high between two rises is the difference. */
  riseHigh: number[];
  /** The window's edges while it may still be levels: with fewer than two rises, three at most. */
  edges: { readonly level: 0 | 1; readonly cycle: number }[];
}
const MAX_EDGES = 3;

export interface MachineEvents {
  serial(byte: number): void;
  pin(name: string, state: PinState, atMs: number): void;
  /** Línea T, T3.2: the program set USART0, or set it otherwise. Before the first byte at that speed. */
  uart?(config: UsartConfig, atMs: number): void;
}

export interface UsartConfig {
  /** The real one, from UBRR0 and U2X0. */
  readonly baud: number;
  readonly dataBits: number;
  readonly parity: "none" | "even" | "odd";
  readonly stopBits: 1 | 2;
}

export class AvrMachine {
  readonly cpu: CPU;
  private readonly ports = new Map<string, { port: AVRIOPort; bit: number }>();
  /** The pins something outside drives, by port: a bit each. */
  private readonly driven = new Map<string, number>();
  private readonly traces = new Map<string, Trace>();
  /** Etapa 23.2: who watches each pin (../parts/devices.ts), and the level they last saw. */
  private readonly watchers = new Map<string, { fns: ((level: 0 | 1 | null, cycle: number) => void)[]; last: 0 | 1 | null }>();
  private readonly reported = new Map<string, PinState>();
  private readonly usart: AVRUSART;
  private readonly adc: AVRADC;
  private readonly rx: number[] = [];
  private uartChanged = false;
  private uartSent = "";
  // Etapa 18.5: the sensors' clock is the CPU's (cycles at 16 MHz); "real" timing by default (D6).
  private readonly i2c = new I2cBus({
    timing: timingContext({ mode: "real", clock: new ExternalClock(() => (this.cpu.cycles * 1_000_000) / CLOCK_HZ) }),
  });
  /** Línea P, P3: the parts on the SPI pins, each with its chip-select. */
  private readonly spiParts: SpiPart[] = [];
  private readonly events: MachineEvents;
  private windowStart = 0;
  private readonly timers: AVRTimer[] = [];
  private readonly watchdog: AVRWatchdog;
  /** Etapa 18.9: asleep, the address the CPU stopped at (it wakes when an interrupt moves it). */
  private sleepingAt: number | null = null;
  private sleepDeep = false;
  /** Etapa 18.9: simulated time per CPU mode and per sensor state. */
  readonly power: PowerLedger;

  constructor(program: Uint16Array, events: MachineEvents) {
    this.events = events;
    this.cpu = new CPU(program);
    const clock = new AVRClock(this.cpu, CLOCK_HZ, clockConfig);
    for (const config of [timer0Config, timer1Config, timer2Config]) this.timers.push(new AVRTimer(this.cpu, config));
    this.watchdog = new AVRWatchdog(this.cpu, watchdogConfig, clock);
    this.usart = new AVRUSART(this.cpu, usart0Config, CLOCK_HZ);
    this.usart.onByteTransmit = (byte) => {
      this.reportUart();
      this.events.serial(byte);
    };
    this.usart.onConfigurationChange = () => {
      this.uartChanged = true;
    };
    this.adc = new AVRADC(this.cpu, adcConfig);
    const spi = new AVRSPI(this.cpu, spiConfig, CLOCK_HZ);
    spi.onByte = (out) => {
      const chosen = this.spiParts.filter((p) => this.level(p.cs) === 0);
      // Two parts with their select low answer at once, and a 0 wins; with nobody, MISO idles high.
      const back = chosen.reduce((all, p) => all & (p.device.exchange([out], { dc: p.dc ? this.level(p.dc) : null })[0] ?? 0xff), 0xff);
      this.cpu.addClockEvent(() => spi.completeTransfer(back), spi.transferCycles);
    };
    const twi = new AVRTWI(this.cpu, twiConfig, CLOCK_HZ);
    twi.eventHandler = twiHandler(twi, this.i2c, (bits, done) => {
      // Ideal times: at once, as every sensor answers then.
      if (this.timingMode === "ideal") done();
      else this.cpu.addClockEvent(done, Math.round((bits * CLOCK_HZ) / twi.sclFrequency));
    });
    for (const { letter, config, pins } of PORTS) {
      const port = new AVRIOPort(this.cpu, config);
      for (const bit of pins) this.ports.set(`P${letter}${bit}`, { port, bit });
      port.addListener(() => this.sample(letter));
      // Línea T, T2b: a pin nothing drives reads its pull-up when it has one (avr8js reads 0 there):
      // a button still without its wires is not a pressed button.
      this.cpu.readHooks[config.PIN] = (addr) => (this.cpu.data[addr] ?? 0) | ((this.cpu.data[config.PORT] ?? 0) & ~(this.cpu.data[config.DDR] ?? 0) & ~(this.driven.get(letter) ?? 0) & 0xff);
    }
    for (const name of this.ports.keys()) this.traces.set(name, { level: 0, since: 0, high: 0, rises: [], riseHigh: [], edges: [] });
    this.power = new PowerLedger(() => (this.cpu.cycles * 1_000_000) / CLOCK_HZ);
    this.power.setState("cpu", "avr8js", "active");
    this.i2c.meter(this.power);
  }

  /** Etapa 18.9: the CPU's mode: "active", or the sleep mode it is in. */
  get cpuMode(): string {
    return this.power.state("cpu") ?? "active";
  }

  /** Simulated milliseconds since reset. */
  get ms(): number {
    return this.cpu.cycles / (CLOCK_HZ / 1000);
  }

  /** Runs the CPU for `cycles` clock cycles (whole instructions: it may run a few more). */
  run(cycles: number): void {
    const end = this.cpu.cycles + cycles;
    while (this.cpu.cycles < end) {
      if (this.rx.length > 0 && !this.usart.rxBusy) this.usart.writeByte(this.rx.shift() ?? 0);
      const next = Math.min(end, this.windowStart + WINDOW_CYCLES);
      while (this.cpu.cycles < next) {
        if (this.sleepingAt !== null) {
          this.sleep(next);
          continue;
        }
        const sleeps = this.cpu.progMem[this.cpu.pc] === SLEEP_OPCODE && (this.cpu.data[SMCR] ?? 0) & 0x01;
        avrInstruction(this.cpu);
        this.cpu.tick();
        if (sleeps) this.fallAsleep();
        if (this.rx.length > 0 && !this.usart.rxBusy) this.usart.writeByte(this.rx.shift() ?? 0);
      }
      if (this.cpu.cycles >= this.windowStart + WINDOW_CYCLES) this.closeWindow();
    }
    this.reportUart();
  }

  /** The registers are written one by one: it is told when the port is on and used, or a slice ends. */
  private reportUart(): void {
    if (!this.uartChanged || !(this.usart.txEnable || this.usart.rxEnable)) return;
    this.uartChanged = false;
    const config: UsartConfig = {
      baud: this.usart.baudRate,
      dataBits: this.usart.bitsPerChar,
      parity: this.usart.parityEnabled ? (this.usart.parityOdd ? "odd" : "even") : "none",
      stopBits: this.usart.stopBits === 2 ? 2 : 1,
    };
    const key = JSON.stringify(config);
    if (key === this.uartSent) return;
    this.uartSent = key;
    this.events.uart?.(config, this.ms);
  }

  /** After a SLEEP with SE set: the CPU stops where it is, in the mode SMCR says. */
  private fallAsleep(): void {
    const mode = sleepModeOf(this.cpu.data[SMCR] ?? 0);
    this.sleepingAt = this.cpu.pc;
    this.sleepDeep = mode !== "idle" && mode !== "adc-noise";
    this.power.setState("cpu", "avr8js", mode);
  }

  /**
   * Asleep: time moves on to the next thing that can wake the CPU (or to `limit`, the end of this
   * slice): in idle the next clock event; in a deep sleep the watchdog's, the other clocks stopped.
   */
  private sleep(limit: number): void {
    const cpu = this.cpu;
    const queue = cpu as unknown as CpuClockQueue;
    if (this.sleepDeep) {
      let wake = limit;
      for (let e = queue.nextClockEvent; e; e = e.next) if (e.callback === this.watchdog.checkWatchdog) wake = Math.min(wake, e.cycles);
      const target = Math.max(cpu.cycles + 1, wake);
      this.freeze(target - cpu.cycles);
      cpu.cycles = target;
    } else {
      const event = queue.nextClockEvent?.cycles ?? limit;
      cpu.cycles = Math.max(cpu.cycles + 1, Math.min(limit, event));
    }
    cpu.tick();
    if (cpu.pc !== this.sleepingAt) {
      this.sleepingAt = null;
      this.power.setState("cpu", "avr8js", "active");
    }
  }

  /** A deep sleep of `cycles`: every clock but the watchdog's stands still meanwhile. */
  private freeze(cycles: number): void {
    const queue = this.cpu as unknown as CpuClockQueue;
    const entries: ClockEntry[] = [];
    for (let e = queue.nextClockEvent; e; e = e.next) entries.push(e);
    for (const e of entries) if (e.callback !== this.watchdog.checkWatchdog) e.cycles += cycles;
    entries.sort((a, b) => a.cycles - b.cycles);
    entries.forEach((e, i) => (e.next = entries[i + 1] ?? null));
    queue.nextClockEvent = entries[0] ?? null;
    for (const timer of this.timers) (timer as unknown as TimerCycles).lastCycle += cycles;
  }

  /** Bytes for USART0's receiver, as typed in the serial monitor. */
  writeSerial(bytes: Iterable<number>): void {
    for (const b of bytes) this.rx.push(b & 0xff);
  }

  /**
   * An input from the board's side: a digital level (0 or 1) on a port pin, or a voltage on an
   * analog input (PC0…PC5 are ADC0…ADC5). A pin left floating reads its pull-up when it has one.
   */
  setInput(pin: string, value: number): void {
    const where = this.ports.get(pin);
    if (!where) throw new Error(`no pin ${pin} on the ATmega328P`);
    this.driven.set(pin[1] ?? "", (this.driven.get(pin[1] ?? "") ?? 0) | (1 << where.bit));
    if (pin.startsWith("PC") && !(value === 0 || value === 1)) {
      this.adc.channelValues[where.bit] = Math.max(0, Math.min(this.adc.avcc, value));
      return;
    }
    if (pin.startsWith("PC")) this.adc.channelValues[where.bit] = value ? this.adc.avcc : 0;
    where.port.setPin(where.bit, value !== 0);
  }

  /** A device on the TWI bus (SDA PC4, SCL PC5): a sensor model from ../sensors. */
  attachI2c(device: I2cDevice): void {
    this.i2c.attach(device);
  }

  /** Etapa 18.5: the sensors' times, "real" (measured) or "ideal" (at once). */
  setTimingMode(mode: TimingMode): void {
    this.i2c.setMode(mode);
  }

  get timingMode(): TimingMode {
    return this.i2c.mode;
  }

  /** Etapa 18.6: each I²C message on the TWI bus. */
  onI2c(listener: ((t: I2cTransaction) => void) | null): void {
    this.i2c.onTransaction(listener);
  }

  /** Etapa 23.2: the pins as the parts that live next to the CPU see them. */
  pinIo(): PinIo {
    const io: PinIo = {
      hz: CLOCK_HZ,
      now: () => this.cpu.cycles,
      level: (pin) => this.level(pin),
      watch: (pin, fn) => {
        if (!this.ports.has(pin)) throw new Error(`no pin ${pin} on the ATmega328P`);
        const w = this.watchers.get(pin) ?? { fns: [], last: this.level(pin) };
        w.fns.push(fn);
        this.watchers.set(pin, w);
      },
      drive: (pin, level) => this.setInput(pin, level),
      // exactly 0 or 1 V would be taken as a level: nudged, as the page's knobs do
      volts: (pin, v) => this.setInput(pin, v === 0 ? 1e-6 : v === 1 ? 1.000001 : v),
      attach: (device) => this.attachI2c(device),
      spi: (part) => {
        this.spiParts.push(part);
        io.watch(part.cs, (level) => (level === 0 ? part.device.select() : part.device.deselect()));
      },
      at: (cycle, fn) => this.cpu.addClockEvent(fn, Math.max(1, cycle - this.cpu.cycles)),
    };
    return io;
  }

  /** The last state reported for each pin the program drives. */
  pins(): ReadonlyMap<string, PinState> {
    return this.reported;
  }

  private level(name: string): 0 | 1 | null {
    const where = this.ports.get(name);
    if (!where) return null;
    const state = where.port.pinState(where.bit);
    if (state === AvrPinState.High) return 1;
    if (state === AvrPinState.Low) return 0;
    return null; // an input: not the program's output
  }

  private sample(letter: string): void {
    const now = this.cpu.cycles;
    for (const [name, trace] of this.traces) {
      if (name[1] !== letter) continue;
      const level = this.level(name);
      const w = this.watchers.get(name);
      if (w && w.last !== level) {
        w.last = level;
        for (const fn of w.fns) fn(level, now);
      }
      if (level === null || level === trace.level) continue;
      if (trace.level === 1) trace.high += now - Math.max(trace.since, this.windowStart);
      if (level === 1) {
        trace.rises.push(now);
        trace.riseHigh.push(trace.high);
      }
      if (trace.edges.length < MAX_EDGES) trace.edges.push({ level, cycle: now });
      trace.level = level;
      trace.since = now;
    }
  }

  private closeWindow(): void {
    const end = this.windowStart + WINDOW_CYCLES;
    for (const [name, trace] of this.traces) {
      const driven = this.level(name) !== null;
      if (trace.level === 1) trace.high += end - Math.max(trace.since, this.windowStart);
      let state: PinState | null = null;
      if (trace.rises.length >= 2) {
        // The median period: a stretch held high or low inside the window (analogWrite 0 or 255
        // switches the timer off) does not drag the frequency down.
        const periods = trace.rises.slice(1).map((r, i) => r - (trace.rises[i] ?? r)).sort((x, y) => x - y);
        const hz = CLOCK_HZ / Math.max(1, periods[Math.floor(periods.length / 2)] ?? 1);
        // The duty over whole periods, first rise to last: a window cuts no pulse in half.
        const first = trace.rises[0] ?? 0;
        const last = trace.rises[trace.rises.length - 1] ?? first;
        const highBetween = (trace.riseHigh[trace.riseHigh.length - 1] ?? 0) - (trace.riseHigh[0] ?? 0);
        const duty = last > first ? highBetween / (last - first) : trace.high / WINDOW_CYCLES;
        state = { kind: "pwm", hz: Math.round(hz * 10) / 10, duty: Math.round(Math.min(1, duty) * 100_000) / 100_000 };
      } else if (driven) {
        // After a PWM, its last pulse is still the PWM's: only the level it stays at.
        if (this.reported.get(name)?.kind !== "pwm")
          for (const e of trace.edges) this.report(name, { kind: "digital", level: e.level }, e.cycle);
        state = { kind: "digital", level: trace.level };
      }
      trace.high = 0;
      trace.rises = [];
      trace.riseHigh = [];
      trace.edges = [];
      if (state) this.report(name, state, end);
    }
    this.windowStart = end;
  }

  private report(name: string, state: PinState, cycle: number): void {
    if (!changed(this.reported.get(name), state)) return;
    this.reported.set(name, state);
    this.events.pin(name, state, cycle / (CLOCK_HZ / 1000));
  }
}

/**
 * avr8js's TWI asks and the bus answers after the bits it takes, at the SCL TWBR and the prescaler
 * give (Línea T, T3.8; DS40002061B, 22.5.2): 1 for a start or a stop, 9 for an address or a byte,
 * with its ACK. No clock stretching, no arbitration.
 */
function twiHandler(twi: AVRTWI, bus: I2cBus, after: (bits: number, done: () => void) => void): TWIEventHandler {
  return {
    start: () => after(1, () => twi.completeStart()),
    stop: () =>
      after(1, () => {
        bus.stop();
        twi.completeStop();
      }),
    connectToSlave: (addr, write) => {
      // The message is logged from here, where it starts.
      const ack = bus.connect(addr, write);
      after(9, () => twi.completeConnect(ack));
    },
    writeByte: (value) => after(9, () => twi.completeWrite(bus.write(value))),
    readByte: () => after(9, () => twi.completeRead(bus.read())),
  };
}

function changed(before: PinState | undefined, now: PinState): boolean {
  if (!before || before.kind !== now.kind) return true;
  if (before.kind === "digital" && now.kind === "digital") return before.level !== now.level;
  if (before.kind === "pwm" && now.kind === "pwm") {
    // Etapa 23.6: a slow PWM is judged by its pulse too. At 50 Hz a duty step of 0.004 is 80 µs,
    // 14° of a servo, so a radar's 10° steps went unreported; 20 µs of pulse (3.6°) is one now.
    const pulseStep = Math.abs(before.duty / before.hz - now.duty / now.hz);
    return Math.abs(before.duty - now.duty) > 0.004 || pulseStep > 20e-6 || Math.abs(before.hz - now.hz) > before.hz * 0.02;
  }
  return true;
}
