// Etapa 17.5: the ESP32 sensor labs compiled to WebAssembly, behind the emulator protocol, in a
// Web Worker (apps/web: wasm.worker.ts). The page talks to it as to avr8js or Pyodide: `load`
// with the .wasm's URL, `i2c` with the sensor values (the data source of Etapa 17.4), `stop`.

import { ClientMessageSchema, PROTOCOL_VERSION, type ServerMessage } from "../protocol.ts";
import { i2cModel, type I2cModelName, setI2cValues } from "../sensors/catalog.ts";
import { I2cBus, type RegisterDevice } from "../sensors/i2c.ts";
import { applyI2cExtras } from "../sensors/model-binding.ts";
import { canSuspend, runWasm, type WasmEnd } from "./program.ts";

/**
 * How much simulated time a run may use: as long as an emulator session with JSPI (the page
 * paces it); 30 s without, where the program runs flat out and cannot be told anything.
 */
export const WASM_LIMIT_MS = { paced: 15 * 60_000, flat: 30_000 } as const;

/**
 * What the run reaches. Only the I²C bus is there (through firmlab-i2c's sensor_bus_t): no GPIO,
 * no Wi-Fi, no UART input, since the ESP32 itself is not emulated.
 */
export const WASM_PERIPHERALS = { i2c: "partial", gpio: "missing", uart: "missing", network: "missing" } as const;

/**
 * The sensor board on GPIO 8 and 9 that the SEN labs wire (the blocks' examples, board_pins.h):
 * each chip at its example's address, so a scan finds the four and each driver finds its own.
 */
export const WASM_SENSOR_BOARD: readonly { readonly model: I2cModelName; readonly address: number }[] = [
  { model: "bmm350", address: 0x14 },
  { model: "fxl6408", address: 0x44 },
  { model: "bmi270", address: 0x68 },
  { model: "bme688", address: 0x76 },
];

export interface WasmScopeLike {
  postMessage(message: string): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
}

export interface WasmDeps {
  fetchBytes(url: string): Promise<ArrayBuffer>;
  /** Wall-clock milliseconds (performance.now). */
  now(): number;
  /** Waits `ms` wall-clock milliseconds (setTimeout). */
  sleep(ms: number): Promise<void>;
}

const realDeps: WasmDeps = {
  fetchBytes: async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`download failed (${response.status}): ${url}`);
    return response.arrayBuffer();
  },
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** What the page sees when a run ends. */
function endStatus(end: WasmEnd): { state: "halted" | "error"; reason: string } {
  switch (end.kind) {
    case "exit":
      return end.code === 0 ? { state: "halted", reason: "program_ended" } : { state: "error", reason: `exit ${end.code}` };
    case "stopped":
      return { state: "halted", reason: "stopped" };
    case "time-limit":
      return { state: "halted", reason: "time_limit" };
    case "trap":
      return { state: "error", reason: end.message };
  }
}

export function serveWasm(scope: WasmScopeLike, deps: WasmDeps = realDeps): void {
  const post = (message: ServerMessage) => scope.postMessage(JSON.stringify(message));
  const bus = new I2cBus();
  const sensors = new Map<number, RegisterDevice>();
  const attach = (model: I2cModelName, address: number): RegisterDevice | null => {
    const known = sensors.get(address);
    if (known) return known;
    const device = i2cModel(model, address);
    if (!device) return null;
    sensors.set(address, device);
    bus.attach(device);
    return device;
  };
  for (const s of WASM_SENSOR_BOARD) attach(s.model, s.address);

  let started = false;
  let stopping = false;
  let simulated = 0;
  const t0 = deps.now();
  let measuredFrom = t0;
  let simulatedFrom = 0;

  async function run(url: string): Promise<void> {
    const bytes = await deps.fetchBytes(url);
    post({ v: PROTOCOL_VERSION, type: "ready", engine: "WebAssembly", peripherals: { ...WASM_PERIPHERALS } });
    const end = await runWasm(bytes, bus, {
      output: (data) => post({ v: PROTOCOL_VERSION, type: "serial", data, at: simulated }),
      wait: async (ms) => {
        simulated += ms;
        await deps.sleep(ms);
        const now = deps.now();
        if (now - measuredFrom >= 1000) {
          const ratio = Math.round(((simulated - simulatedFrom) / (now - measuredFrom)) * 100) / 100;
          post({ v: PROTOCOL_VERSION, type: "speed", ratio });
          measuredFrom = now;
          simulatedFrom = simulated;
        }
      },
      stopping: () => stopping,
    }, { limitMs: canSuspend() ? WASM_LIMIT_MS.paced : WASM_LIMIT_MS.flat });
    post({ v: PROTOCOL_VERSION, type: "status", ...endStatus(end) });
  }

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
        if (m.format !== "wasm") {
          post({ v: PROTOCOL_VERSION, type: "status", state: "error", reason: "this engine runs WebAssembly drivers" });
          return;
        }
        if (started) return;
        started = true;
        run(m.url).catch((error: unknown) =>
          post({ v: PROTOCOL_VERSION, type: "status", state: "error", reason: error instanceof Error ? error.message : String(error) }),
        );
        return;
      case "stop":
        stopping = true;
        if (!started) post({ v: PROTOCOL_VERSION, type: "status", state: "halted", reason: "stopped" });
        return;
      case "reset":
      case "serial":
      case "input":
        return;
      case "i2c": {
        const device = attach(m.model, m.address);
        if (!device) return;
        setI2cValues(device, m.values);
        applyI2cExtras(device, { raw: m.raw, calibration: m.calibration });
        return;
      }
    }
  });
}
