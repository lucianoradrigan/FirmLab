import { Emitter } from "./emitter.ts";
import type { DeviceModel, DeviceState } from "./parts/devices.ts";
import type { PowerSnapshot } from "./power.ts";
import type { I2cModelName } from "./sensors/catalog.ts";
import type { I2cExtras } from "./sensors/model-binding.ts";
import type { TimingMode } from "./sensors/timing.ts";
import {
  type Capabilities,
  type ClientMessage,
  type I2cLogEntry,
  type SpiLogEntry,
  type UartConfig,
  FEATURES,
  isUnknownServerType,
  PROTOCOL_VERSION,
  type ServerMessage,
  ServerMessageSchema,
} from "./protocol.ts";
import type {
  PinEvent,
  PinState,
  SerialChunk,
  SimAdapter,
  SimProgram,
  SimStatus,
  Unsubscribe,
} from "./types.ts";

/** Lo mínimo de un WebSocket que usa el adaptador (el del navegador cumple; los tests usan uno falso). */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: "open" | "close" | "error", listener: () => void): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
}

const OPEN = 1;

/** Línea T, T3.5: bytes a program sent by a wired port. */
/** The runner takes messages of up to 8 KB, and a byte is up to four characters. */
const RX_BATCH = 1024;

export interface UartSent {
  readonly port: string;
  readonly bytes: readonly number[];
  readonly at: number;
}

export interface EmulatorAdapter extends SimAdapter {
  readonly kind: "emulator";
  /** Estado de los periféricos que anunció el emulador al cargar. */
  peripherals(): Readonly<Record<string, "ok" | "partial" | "blocks" | "missing">>;
  /** Velocidad del tiempo simulado frente al real (1 = tiempo real); null si el emulador no la informa. */
  speed(): number | null;
  onSpeed(listener: (ratio: number) => void): Unsubscribe;
  /** Puts an I²C sensor model on the bus and sets its values (engines in the browser, Etapa 14.6). */
  /** Etapa 17.3: `extras`, a sensor model's calibration and raw registers (sensors/model-binding.ts). */
  setI2c(model: I2cModelName, address: number, values: Readonly<Record<string, number>>, extras?: I2cExtras): void;
  /** Etapa 18.5: the sensors' times, kept and sent again before each load. */
  setTiming(mode: TimingMode): void;
  /** Etapa 18.6: each batch of I²C transactions the engine reports (`dropped`: left out of it). */
  onI2cLog(listener: (batch: I2cLogBatch) => void): Unsubscribe;
  /** Etapa 18.9: the power meter's totals, as the engine last sent them (null: it sends none). */
  power(): PowerSnapshot | null;
  onPower(listener: (snapshot: PowerSnapshot) => void): Unsubscribe;
  /**
   * Etapa 23.2: a part next to the CPU (parts/devices.ts) on the board's pins; kept and sent again,
   * with its last input, before each load. The Uno's in-browser engine runs them all; the Pi's, the
   * ones on its I²C bus. For the other engines, PagePlant (parts/page-plant.ts).
   */
  addDevice(id: string, model: DeviceModel, pins: Readonly<Record<string, string>>, options?: Readonly<Record<string, number>>): void;
  deviceInput(id: string, values: Readonly<Record<string, number>>): void;
  onDevice(listener: (event: { readonly id: string; readonly state: DeviceState }) => void): Unsubscribe;
  /** Etapa 27.4: the SPI frames of the emulated board. */
  onSpiLog(listener: (batch: SpiLogBatch) => void): Unsubscribe;
  /** Etapa 27.4: a display's changed rectangle (RGB565, decoded). */
  onDisplay(listener: (update: DisplayUpdate) => void): Unsubscribe;
  /** Línea T, T1: what the engine lets the page do with its time; null until it says (an old one never does). */
  capabilities(): Capabilities | null;
  onCapabilities(listener: (c: Capabilities) => void): Unsubscribe;
  /** Línea T, T1: simulated per wall-clock time (0: paused). For an engine that announced it. */
  setPace(rate: number): void;
  /** How much simulated time goes by per wall-clock time now: 0 paused, the measured speed when it is known. */
  flow(): number;
  /** Línea T, T3.2: how the program set each serial port, by its name; empty until it does. */
  uarts(): ReadonlyMap<string, UartConfig>;
  onUart(listener: (config: UartConfig) => void): Unsubscribe;
  /**
   * Línea T, T3.5: wires a port to another board. From then on onUartTx hears its bytes and
   * uartReceive puts bytes on its RX. Kept across loads.
   */
  openUart(port: string, on: boolean): void;
  onUartTx(listener: (sent: UartSent) => void): Unsubscribe;
  uartReceive(port: string, bytes: readonly number[]): void;
  /** Línea T, T0.1: messages skipped since the load because this page does not know their type. */
  skipped(): number;
}

export interface SpiLogBatch {
  readonly entries: readonly SpiLogEntry[];
  readonly dropped: number;
}

export interface DisplayUpdate {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** w × h pixels, RGB565, row by row. */
  readonly pixels: Uint16Array;
}

/** RGB565 big-endian bytes in base64 → pixels. */
export function decodeRgb565(base64: string): Uint16Array {
  const bin = atob(base64);
  const out = new Uint16Array(bin.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = (bin.charCodeAt(2 * i) << 8) | bin.charCodeAt(2 * i + 1);
  return out;
}

export interface I2cLogBatch {
  readonly entries: readonly I2cLogEntry[];
  readonly dropped: number;
}

/**
 * Un SimAdapter que habla con un emulador del servidor. Los mensajes salientes esperan a que el
 * socket abra; los entrantes se validan y uno inválido detiene la sesión con un error claro. Uno de
 * un tipo que esta web no conoce (un servidor más nuevo) se salta y se cuenta (Línea T, T0.1).
 */
export function createWebSocketAdapter(connect: () => SocketLike, features: readonly string[] = FEATURES): EmulatorAdapter {
  const serial = new Emitter<SerialChunk>();
  const pinEvents = new Emitter<PinEvent>();
  const statusEvents = new Emitter<SimStatus>();
  const pinMap = new Map<string, PinState>();
  let peripherals: Record<string, "ok" | "partial" | "blocks" | "missing"> = {};
  const speedEvents = new Emitter<number>();
  const i2cEvents = new Emitter<I2cLogBatch>();
  const powerEvents = new Emitter<PowerSnapshot>();
  let power: PowerSnapshot | null = null;
  const deviceEvents = new Emitter<{ readonly id: string; readonly state: DeviceState }>();
  const spiEvents = new Emitter<SpiLogBatch>();
  const displayEvents = new Emitter<DisplayUpdate>();
  const capabilityEvents = new Emitter<Capabilities>();
  let capabilities: Capabilities | null = null;
  const uartEvents = new Emitter<UartConfig>();
  const uarts = new Map<string, UartConfig>();
  const uartTxEvents = new Emitter<UartSent>();
  const openUarts = new Set<string>();
  /** Etapa 27.4: the inputs of the emulator's own parts (an RC522's card), sent again on each load. */
  const partInputs = new Map<string, Record<string, number>>();
  const devices = new Map<string, { model: DeviceModel; pins: Record<string, string>; options: Record<string, number>; input: Record<string, number> }>();
  const sendDevice = (id: string) => {
    const d = devices.get(id);
    if (!d) return;
    send({ v: PROTOCOL_VERSION, type: "device", id, model: d.model, pins: { ...d.pins }, ...(Object.keys(d.options).length ? { options: { ...d.options } } : {}) });
    if (Object.keys(d.input).length) send({ v: PROTOCOL_VERSION, type: "device-input", id, values: { ...d.input } });
  };
  let timing: TimingMode | null = null;
  let speed: number | null = null;
  let pace = 1;
  let skipped = 0;
  let status: SimStatus = { state: "idle" };
  let socket: SocketLike | null = null;
  let queue: string[] = [];
  let ready: ((value: void) => void) | null = null;
  let failed: ((reason: Error) => void) | null = null;

  const setStatus = (next: SimStatus) => {
    status = next;
    statusEvents.emit(next);
    if (next.state === "error") failed?.(new Error(next.reason));
  };

  const send = (message: ClientMessage) => {
    const text = JSON.stringify(message);
    if (socket?.readyState === OPEN) socket.send(text);
    else queue.push(text);
  };

  const receive = (message: ServerMessage) => {
    switch (message.type) {
      case "ready":
        peripherals = { ...message.peripherals };
        setStatus({ state: "running" });
        ready?.();
        ready = failed = null;
        return;
      case "serial":
        serial.emit({ text: message.data, tone: "plain", at: message.at });
        return;
      case "pin":
        pinMap.set(message.pin, message.state);
        pinEvents.emit({ pin: message.pin, state: message.state, at: message.at });
        return;
      case "speed":
        speed = message.ratio;
        speedEvents.emit(message.ratio);
        return;
      case "i2c-log":
        i2cEvents.emit({ entries: message.entries, dropped: message.dropped ?? 0 });
        return;
      case "power":
        power = { at: message.at, parts: message.parts };
        powerEvents.emit(power);
        return;
      case "device":
        deviceEvents.emit({ id: message.id, state: message.state });
        return;
      case "spi-log":
        spiEvents.emit({ entries: message.entries, dropped: message.dropped ?? 0 });
        return;
      case "display": {
        const { id, width, height, x, y, w, h } = message;
        displayEvents.emit({ id, width, height, x, y, w, h, pixels: decodeRgb565(message.rgb565) });
        return;
      }
      case "capabilities":
        capabilities = { pause: message.pause, rate: message.rate, uartConfig: message.uartConfig };
        capabilityEvents.emit(capabilities);
        return;
      case "uart-config": {
        const { port, baud, dataBits, parity, stopBits, at } = message;
        const config = { port, baud, dataBits, parity, stopBits, at };
        uarts.set(port, config);
        uartEvents.emit(config);
        return;
      }
      case "uart-tx":
        uartTxEvents.emit({ port: message.port, bytes: message.bytes, at: message.at });
        return;
      case "status":
        if (message.state === "running") setStatus({ state: "running" });
        else setStatus({ state: message.state, reason: message.reason ?? message.state });
        return;
    }
  };

  const open = () => {
    socket?.close();
    const s = connect();
    socket = s;
    // A socket that a new load or dispose() left behind says nothing more to this session.
    const current = () => socket === s;
    s.addEventListener("open", () => {
      if (!current()) return;
      for (const text of queue) s.send(text);
      queue = [];
    });
    s.addEventListener("message", ({ data }) => {
      if (!current()) return;
      let parsed: unknown;
      try {
        parsed = typeof data === "string" ? JSON.parse(data) : undefined;
      } catch {
        parsed = undefined;
      }
      const message = ServerMessageSchema.safeParse(parsed);
      if (message.success) receive(message.data);
      else if (isUnknownServerType(parsed)) skipped++;
      else setStatus({ state: "error", reason: "The emulator sent a message this guide does not understand" });
    });
    s.addEventListener("error", () => {
      if (current()) setStatus({ state: "error", reason: "Connection to the emulator failed" });
    });
    s.addEventListener("close", () => {
      if (current() && status.state === "running") setStatus({ state: "error", reason: "The emulator closed the connection" });
    });
  };

  return {
    kind: "emulator",
    load(program: SimProgram) {
      if (program.kind !== "firmware")
        return Promise.reject(new Error("An emulator runs a compiled firmware image"));
      pinMap.clear();
      power = null;
      capabilities = null;
      uarts.clear();
      pace = 1;
      speed = null;
      skipped = 0;
      open();
      const done = new Promise<void>((resolve, reject) => {
        ready = resolve;
        failed = reject;
      });
      if (timing) send({ v: PROTOCOL_VERSION, type: "timing", mode: timing });
      for (const id of devices.keys()) sendDevice(id);
      for (const [id, values] of partInputs) send({ v: PROTOCOL_VERSION, type: "device-input", id, values: { ...values } });
      send({ v: PROTOCOL_VERSION, type: "load", board: program.board, format: program.format, url: program.url, ...(features.length ? { features: [...features] } : {}) });
      // C3.2: after `load`, which the runner takes as the session's first message. No engine has run the
      // program yet: it still has the firmware to fetch.
      for (const port of openUarts) send({ v: PROTOCOL_VERSION, type: "uart-open", port, on: true });
      return done;
    },
    reset() {
      pinMap.clear();
      uarts.clear();
      send({ v: PROTOCOL_VERSION, type: "reset" });
    },
    step() {},
    writeSerial(text) {
      send({ v: PROTOCOL_VERSION, type: "serial", data: text });
    },
    setInput(pin, value) {
      send({ v: PROTOCOL_VERSION, type: "input", pin, value });
    },
    setI2c(model, address, values, extras) {
      send({
        v: PROTOCOL_VERSION,
        type: "i2c",
        model,
        address,
        values: { ...values },
        ...(extras?.raw !== undefined ? { raw: extras.raw && { ...extras.raw } } : {}),
        ...(extras?.calibration
          ? {
              calibration: {
                ...(extras.calibration.registros ? { registros: { ...extras.calibration.registros } } : {}),
                ...(extras.calibration.otp ? { otp: [...extras.calibration.otp] } : {}),
                ...(extras.calibration.coeficientes ? { coeficientes: { ...extras.calibration.coeficientes } } : {}),
              },
            }
          : {}),
      });
    },
    setTiming(mode) {
      timing = mode;
      if (socket) send({ v: PROTOCOL_VERSION, type: "timing", mode });
    },
    onI2cLog: (listener) => i2cEvents.on(listener),
    addDevice(id, model, pins, options = {}) {
      devices.set(id, { model, pins: { ...pins }, options: { ...options }, input: devices.get(id)?.input ?? {} });
      if (socket) sendDevice(id);
    },
    deviceInput(id, values) {
      const d = devices.get(id);
      if (d) d.input = { ...d.input, ...values };
      else partInputs.set(id, { ...partInputs.get(id), ...values });
      if (socket) send({ v: PROTOCOL_VERSION, type: "device-input", id, values: { ...values } });
    },
    onDevice: (listener) => deviceEvents.on(listener),
    onSpiLog: (listener) => spiEvents.on(listener),
    onDisplay: (listener) => displayEvents.on(listener),
    capabilities: () => capabilities,
    onCapabilities: (listener) => capabilityEvents.on(listener),
    setPace(rate) {
      if (!capabilities) return;
      send({ v: PROTOCOL_VERSION, type: "pace", rate });
      pace = rate;
      speed = null; // what was measured was at the other pace
    },
    flow: () => (pace === 0 ? 0 : (speed ?? pace)),
    uarts: () => uarts,
    onUart: (listener) => uartEvents.on(listener),
    openUart(port, on) {
      if (on) openUarts.add(port);
      else openUarts.delete(port);
      if (socket) send({ v: PROTOCOL_VERSION, type: "uart-open", port, on });
    },
    onUartTx: (listener) => uartTxEvents.on(listener),
    uartReceive(port, bytes) {
      for (let i = 0; i < bytes.length; i += RX_BATCH) send({ v: PROTOCOL_VERSION, type: "uart-rx", port, bytes: bytes.slice(i, i + RX_BATCH) });
    },
    skipped: () => skipped,
    power: () => power,
    onPower: (listener) => powerEvents.on(listener),
    pins: () => pinMap,
    status: () => status,
    peripherals: () => peripherals,
    speed: () => speed,
    onSpeed: (listener) => speedEvents.on(listener),
    onSerial: (listener) => serial.on(listener),
    onPin: (listener) => pinEvents.on(listener),
    onStatus: (listener) => statusEvents.on(listener),
    dispose() {
      socket?.close();
      socket = null;
      queue = [];
      for (const events of [serial, pinEvents, statusEvents, speedEvents, i2cEvents, powerEvents, deviceEvents, spiEvents, displayEvents, capabilityEvents, uartEvents, uartTxEvents]) events.clear();
      status = { state: "idle" };
    },
  };
}
