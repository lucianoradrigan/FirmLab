// The avr8js emulator behind the emulator protocol (protocol.ts), to run inside a Web Worker: the
// page talks to it exactly as it talks to QEMU or Renode on the server (createWebSocketAdapter
// over workerSocket), so the lab screens need nothing new. Real-time pacing: every slice runs as
// many cycles as wall-clock time went by (16 000 per ms), at most MAX_SLICE_MS at once, so a slow
// or busy device falls behind instead of freezing; the measured ratio is sent once a second
// (`speed`, the "×1.0" indicator).
import { PROTOCOL_VERSION, type ServerMessage, ClientMessageSchema } from "../protocol.ts";
import { parseIntelHex } from "./hex.ts";
import type { RegisterDevice } from "../sensors/i2c.ts";
import { i2cModel, setI2cValues } from "../sensors/catalog.ts";
import { applyI2cExtras } from "../sensors/model-binding.ts";
import { AVR8JS_PERIPHERALS, AvrMachine, CLOCK_HZ } from "./machine.ts";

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

  const start = () => {
    stop?.();
    if (!program) return;
    out = [];
    machine = new AvrMachine(program, {
      serial: (byte) => out.push(byte),
      pin: (pin, state, at) => post({ v: PROTOCOL_VERSION, type: "pin", pin, state, at }),
    });
    for (const device of sensors.values()) machine.attachI2c(device);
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
        m.run(Math.round(wall * (CLOCK_HZ / 1000)));
      } catch (error) {
        stop?.();
        post({ v: PROTOCOL_VERSION, type: "status", state: "error", reason: String(error) });
        return;
      }
      if (out.length > 0) {
        post({ v: PROTOCOL_VERSION, type: "serial", data: decoder.decode(Uint8Array.from(out), { stream: true }), at: m.ms });
        out = [];
      }
      const done = clock.now();
      if (done - measuredFrom >= 1000) {
        post({ v: PROTOCOL_VERSION, type: "speed", ratio: Math.round(((m.ms - simulatedFrom) / (done - measuredFrom)) * 100) / 100 });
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
        fetchText(m.url)
          .then((text) => {
            program = parseIntelHex(text);
            start();
            post({ v: PROTOCOL_VERSION, type: "ready", engine: "avr8js", peripherals: { ...AVR8JS_PERIPHERALS } });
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
      case "input":
        try {
          machine?.setInput(m.pin, m.value);
        } catch {
          // A pin the ATmega328P does not have: ignored, like a wire to nowhere.
        }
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
