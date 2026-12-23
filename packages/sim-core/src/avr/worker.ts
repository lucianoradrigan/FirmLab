// The avr8js emulator behind the emulator protocol (protocol.ts), to run inside a Web Worker: the
// page talks to it exactly as it talks to QEMU or Renode on the server (createWebSocketAdapter
// over workerSocket), so the lab screens need nothing new. Real-time pacing: every slice runs as
// many cycles as wall-clock time went by (16 000 per ms), at most MAX_SLICE_MS at once, so a slow
// or busy device falls behind instead of freezing; the measured ratio is sent once a second
// (`speed`, the "×1.0" indicator). Línea T, T1: `pace` multiplies the wall-clock time each slice
// runs; at 0 the chip stands still, and the time spent paused is never made up.
import { capabilitiesMessage, ClientMessageSchema, I2C_LOG_BATCH, type I2cLogEntry, PACE_MAX, PACE_MIN, PROTOCOL_VERSION, powerMessage, type ServerMessage, UART_BATCH } from "../protocol.ts";
import type { TimingMode } from "../sensors/timing.ts";
import { parseIntelHex } from "./hex.ts";
import type { RegisterDevice } from "../sensors/i2c.ts";
import { i2cModel, setI2cValues } from "../sensors/catalog.ts";
import { applyI2cExtras } from "../sensors/model-binding.ts";
import { AVR8JS_PERIPHERALS, AvrMachine, CLOCK_HZ } from "./machine.ts";
import { createDevice, type DeviceModel, type PinDevice } from "../parts/devices.ts";

const SLICE_MS = 10;
const MAX_SLICE_MS = 50;

export interface WorkerScopeLike {
  postMessage(message: string): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
}

export interface Clock {
  now(): number;
  every(ms: number, tick: () => void): () => void;
}

const realClock: Clock = {
  now: () => performance.now(),
  every(ms, tick) {
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  },
};

export function serveAvr(scope: WorkerScopeLike, clock: Clock = realClock, fetchText = (url: string) => fetch(url).then((r) => {
  if (!r.ok) throw new Error(`firmware download failed (${r.status})`);
  return r.text();
})): void {
  let program: Uint16Array | null = null;
  let machine: AvrMachine | null = null;
  let stop: (() => void) | null = null;
  const post = (message: ServerMessage) => scope.postMessage(JSON.stringify(message));
  const decoder = new TextDecoder("utf-8");
  let out: number[] = [];
  // I²C sensors the page put on the bus (Etapa 14.6): they outlive a reset or a new firmware.
  const sensors = new Map<number, RegisterDevice>();
  // Etapa 18.5: the sensors' times ("real" by default, decision D6) and the I²C log (18.6).
  let timingMode: TimingMode = "real";
  // Etapa 23.2: parts next to the CPU (HC-SR04, keypad, WS2812): made again on each start, with the
  // page's last input, like the sensors on the bus.
  const deviceSpecs = new Map<string, { model: DeviceModel; pins: Record<string, string>; options: Record<string, number>; input: Record<string, number> }>();
  let devices = new Map<string, PinDevice>();
  const makeDevice = (id: string) => {
    const spec = deviceSpecs.get(id);
    // A device already on this machine keeps its pins until the next start (its watchers stay).
    if (!spec || !machine || devices.has(id)) return;
    try {
      const device = createDevice(spec.model, spec.pins, machine.pinIo(), spec.options);
      if (!device) return;
      device.input(spec.input);
      devices.set(id, device);
    } catch {
      // A pin the ATmega328P does not have: the part is left off, like a wire to nowhere.
    }
  };
  let features: readonly string[] = [];
  let wired = false;
  const flushSerial = () => {
    if (out.length === 0 || !machine) return;
    post({ v: PROTOCOL_VERSION, type: "serial", data: decoder.decode(Uint8Array.from(out), { stream: true }), at: machine.ms });
    // Línea T, T3.5: D1 is the USB's TX too: what it sends goes to both.
    if (wired) for (let i = 0; i < out.length; i += UART_BATCH) post({ v: PROTOCOL_VERSION, type: "uart-tx", port: "usart0", bytes: out.slice(i, i + UART_BATCH), at: machine.ms });
    out = [];
  };
  // Línea T, T1: simulated per wall-clock time; it outlives a reset, as a button of the page does.
  let rate = 1;
  let log: I2cLogEntry[] = [];
  let dropped = 0;
  const flushLog = () => {
    if (log.length === 0 && dropped === 0) return;
    post({ v: PROTOCOL_VERSION, type: "i2c-log", entries: log, ...(dropped ? { dropped } : {}) });
    log = [];
    dropped = 0;
  };

  const start = () => {
    stop?.();
    if (!program) return;
    out = [];
    machine = new AvrMachine(program, {
      serial: (byte) => out.push(byte),
      pin: (pin, state, at) => post({ v: PROTOCOL_VERSION, type: "pin", pin, state, at }),
      uart: (config, at) => {
        if (!features.includes("uart")) return;
        // What was sent at the old speed goes first.
        flushSerial();
        post({ v: PROTOCOL_VERSION, type: "uart-config", port: "usart0", ...config, at });
      },
    });
    machine.setTimingMode(timingMode);
    machine.onI2c((t) => {
      if (log.length >= I2C_LOG_BATCH) dropped++;
      else log.push({ at: t.atUs / 1000, address: t.address, op: t.op, reg: t.reg, ack: t.ack, bytes: [...t.bytes] });
    });
    for (const device of sensors.values()) machine.attachI2c(device);
    devices = new Map();
    for (const id of deviceSpecs.keys()) makeDevice(id);
    let last = clock.now();
    let measuredFrom = last;
    let simulatedFrom = 0;
    stop = clock.every(SLICE_MS, () => {
      const m = machine;
      if (!m) return;
      const now = clock.now();
      const wall = Math.min(MAX_SLICE_MS, now - last);
      last = now;
      try {
        m.run(Math.round(wall * rate * (CLOCK_HZ / 1000)));
      } catch (error) {
        stop?.();
        post({ v: PROTOCOL_VERSION, type: "status", state: "error", reason: String(error) });
        return;
      }
      flushLog();
      for (const [id, device] of devices) {
        const state = device.poll();
        if (state) post({ v: PROTOCOL_VERSION, type: "device", id, state: { ...state } as Record<string, number | string | boolean | number[]> });
      }
      flushSerial();
      const done = clock.now();
      if (done - measuredFrom >= 1000) {
        post({ v: PROTOCOL_VERSION, type: "speed", ratio: Math.round(((m.ms - simulatedFrom) / (done - measuredFrom)) * 100) / 100 });
        // Etapa 18.9: the power meter, with the speed.
        post(powerMessage(m.power.snapshot()));
        measuredFrom = done;
        simulatedFrom = m.ms;
      }
    });
  };

  scope.addEventListener("message", ({ data }) => {
    let parsed: unknown;
    try {
      parsed = typeof data === "string" ? JSON.parse(data) : undefined;
    } catch {
      parsed = undefined;
    }
    const message = ClientMessageSchema.safeParse(parsed);
    if (!message.success) return;
    const m = message.data;
    switch (m.type) {
      case "load":
        if (m.format !== "hex") {
          post({ v: PROTOCOL_VERSION, type: "status", state: "error", reason: "avr8js runs Intel HEX firmware" });
          return;
        }
        features = m.features ?? [];
        fetchText(m.url)
          .then((text) => {
            program = parseIntelHex(text);
            start();
            post({ v: PROTOCOL_VERSION, type: "ready", engine: "avr8js", peripherals: { ...AVR8JS_PERIPHERALS } });
            const caps = capabilitiesMessage(m.features, { pause: true, rate: { min: PACE_MIN, max: PACE_MAX }, uartConfig: true });
            if (caps) post(caps);
          })
          .catch((error: unknown) => post({ v: PROTOCOL_VERSION, type: "status", state: "error", reason: String(error) }));
        return;
      case "reset":
        start();
        return;
      case "stop":
        // Closing the socket terminates this worker: nothing to finish first.
        return;
      case "serial":
        machine?.writeSerial(new TextEncoder().encode(m.data));
        return;
      case "uart-open":
        if (m.port === "usart0") wired = m.on;
        return;
      case "uart-rx":
        if (m.port === "usart0") machine?.writeSerial(m.bytes);
        return;
      case "input":
        try {
          machine?.setInput(m.pin, m.value);
        } catch {
          // A pin the ATmega328P does not have: ignored, like a wire to nowhere.
        }
        return;
      case "device":
        deviceSpecs.set(m.id, { model: m.model, pins: { ...m.pins }, options: { ...(m.options ?? {}) }, input: deviceSpecs.get(m.id)?.input ?? {} });
        makeDevice(m.id);
        return;
      case "device-input": {
        const spec = deviceSpecs.get(m.id);
        if (spec) spec.input = { ...spec.input, ...m.values };
        devices.get(m.id)?.input(m.values);
        return;
      }
      case "pace":
        rate = m.rate;
        return;
      case "timing":
        timingMode = m.mode;
        machine?.setTimingMode(m.mode);
        return;
      case "i2c": {
        let device = sensors.get(m.address);
        if (!device) {
          device = i2cModel(m.model, m.address) ?? undefined;
          if (!device) return;
          sensors.set(m.address, device);
          machine?.attachI2c(device);
        }
        setI2cValues(device, m.values);
        applyI2cExtras(device, { raw: m.raw, calibration: m.calibration });
        return;
      }
    }
  });
}
