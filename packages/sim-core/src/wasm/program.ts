// Etapa 17.5: a sensor lab of the ESP32 compiled to WebAssembly (tools/wasm/compile.sh): the real
// driver and the student's code, with firmlab-i2c's sensor_bus_t calling the page. The ESP32 is
// not emulated: vTaskDelay advances a simulated clock, and each I²C transaction goes to sim-core's
// register models. Etapa 18.5: the clock is the bus's (µs, sensors/timing.ts): vTaskDelay,
// esp_rom_delay_us and esp_timer_get_time use it, and in "real" mode each transaction moves it on
// by its bus time, so a loop that polls a data-ready flag ends when the simulated time reaches the
// chip's step, without waiting that long in real time. With JavaScript Promise Integration (Chromium, Firefox, Node 24) a delay
// suspends the program, so the page keeps running (the sensor data source, Stop); without it the
// program runs flat out until its simulated time limit.

import type { PowerLedger } from "../power.ts";
import { I2cBus } from "../sensors/i2c.ts";
import type { FocMotor } from "../systems/foc-motor.ts";
import { FOC_PERIOD_S } from "../systems/foc-motor.ts";
import { WasiExit, wasiImports } from "./wasi.ts";

/**
 * Etapa 21.5: the software cost of one transaction through ESP-IDF's I²C master driver (the call,
 * its queue and its interrupt), on top of the bits on the wire, in real mode. From the IM-V2
 * (ESP32-S3 at 240 MHz, 400 kHz): the BMI270's configuration upload, 256 transactions (128 of
 * INIT_ADDR and 128 of 64 bytes to INIT_DATA), took 228.9 ms on the board and 201.3 ms with the
 * wire alone: (228.9 − 201.3) ms / 256 ≈ 108 µs each. (The bench's 202 µs between two INIT_DATA
 * writes holds the INIT_ADDR write too: its wire time and two drivers' costs.)
 */
export const ESP_IDF_I2C_DRIVER_US = 108;

/** Why a run ended: the program returned, or Stop, or it used up its simulated time. */
export type WasmEnd =
  | { readonly kind: "exit"; readonly code: number }
  | { readonly kind: "stopped" }
  | { readonly kind: "time-limit" }
  | { readonly kind: "trap"; readonly message: string };

export interface WasmHost {
  /** Text the program printed (stdout and stderr). */
  output(text: string): void;
  /**
   * A delay of `ms` simulated milliseconds: resolve to go on. Called after the clock moved.
   * With JSPI the program waits for it; without, it is ignored.
   */
  wait?(ms: number): Promise<void>;
  /** Asked at each delay: true ends the run ("stopped"). */
  stopping?(): boolean;
}

export interface WasmRunOptions {
  /** The simulated time after which the run ends ("time-limit"); default 10 minutes. */
  readonly limitMs?: number;
  /** Use JSPI when the engine has it (default true); false runs flat out. */
  readonly suspend?: boolean;
  /**
   * Etapa 18.9: the power meter. The CPU is "delay" inside vTaskDelay and "busy" otherwise (in a
   * busy wait or on the bus: the code's own instructions take no simulated time here).
   */
  readonly power?: PowerLedger;
  /** Línea T, T2d.2: the modelled motor of a FOC lab (firmlab_motor.h); a program that asks for it needs it. */
  readonly motor?: FocMotor;
}

class Stop extends Error {}
class TimeLimit extends Error {}

interface Jspi {
  Suspending: new (fn: (...args: number[]) => Promise<void>) => object;
  promising: (fn: unknown) => () => Promise<unknown>;
}

function jspi(): Jspi | null {
  const wasm = WebAssembly as unknown as Partial<Jspi>;
  return typeof wasm.Suspending === "function" && typeof wasm.promising === "function" ? (wasm as Jspi) : null;
}

/** Whether this engine can suspend a program at each delay (JSPI). */
export function canSuspend(): boolean {
  return jspi() !== null;
}

/** One combined I²C transaction on the bus: null when no device acknowledges. */
export function transact(bus: I2cBus, address: number, write: Uint8Array, readLength: number): Uint8Array | null {
  if (write.length > 0 || readLength === 0) {
    if (!bus.connect(address, true)) {
      bus.stop();
      return null;
    }
    for (const byte of write) bus.write(byte);
  }
  const reply = new Uint8Array(readLength);
  if (readLength > 0) {
    if (!bus.connect(address, false)) {
      bus.stop();
      return null;
    }
    for (let i = 0; i < readLength; i++) reply[i] = bus.read();
  }
  bus.stop();
  return reply;
}

/** Runs a compiled lab once against `bus`, from its _start to its end. */
export async function runWasm(bytes: BufferSource, bus: I2cBus, host: WasmHost, options: WasmRunOptions = {}): Promise<WasmEnd> {
  const module = await WebAssembly.compile(bytes);
  const limit = options.limitMs ?? 600_000;
  const suspending = options.suspend === false ? null : jspi();
  const clock = bus.timing.clock;
  const start0 = clock.now();
  const elapsedMs = () => (clock.now() - start0) / 1000;
  let memory: WebAssembly.Memory | null = null;
  const decoder = new TextDecoder("utf-8");
  const mem = () => {
    if (!memory) throw new Error("no memory yet");
    return memory;
  };

  const advance = (ms: number) => {
    if (host.stopping?.()) throw new Stop();
    clock.advance(Math.max(0, ms) * 1000);
    if (elapsedMs() > limit) throw new TimeLimit();
  };
  const power = options.power;
  power?.setState("cpu", "wasm", "busy");
  // A vTaskDelay: the time it moves the clock is the CPU's waiting time.
  const delayFor = (ms: number) => {
    power?.setState("cpu", "wasm", "delay");
    try {
      advance(ms);
    } finally {
      power?.setState("cpu", "wasm", "busy");
    }
  };
  let sinceRest = 0;
  const imports = WebAssembly.Module.imports(module);
  const firmlab: Record<string, unknown> = {
    i2c(address: number, w: number, wlen: number, r: number, rlen: number): number {
      if (bus.mode === "real") clock.advance(ESP_IDF_I2C_DRIVER_US);
      const write = new Uint8Array(mem().buffer, w, wlen).slice();
      const reply = transact(bus, address & 0x7f, write, rlen);
      if (!reply) return -1;
      new Uint8Array(mem().buffer, r, rlen).set(reply);
      return 0;
    },
    now_ms: () => elapsedMs(),
    // Etapa 18.5: a busy wait in µs (esp_rom_delay_us): the clock moves, the program is not suspended.
    delay_us: (us: number) => advance(us / 1000),
    motor(a: number, b: number, c: number, out: number): void {
      const m = options.motor?.drive(a, b, c);
      if (!m) throw new Error("this lab has no motor");
      advance(FOC_PERIOD_S * 1000);
      sinceRest += FOC_PERIOD_S * 1000;
      new Float64Array(mem().buffer, out, 6).set([m.ia, m.ib, m.ic, m.count, m.targetDeg, m.errorDeg]);
    },
    // The time the motor ran since the last rest: the page follows it, as in a vTaskDelay.
    motor_rest: suspending
      ? new suspending.Suspending(async () => {
          const ms = sinceRest;
          sinceRest = 0;
          await host.wait?.(ms);
          if (host.stopping?.()) throw new Stop();
        })
      : () => {},
    i2c_speed: (hz: number) => bus.setSpeed(hz),
    delay: suspending
      ? new suspending.Suspending(async (ms: number) => {
          delayFor(ms);
          await host.wait?.(ms);
          if (host.stopping?.()) throw new Stop();
        })
      : (ms: number) => delayFor(ms),
  };
  const wasi = wasiImports(
    {
      memory: mem,
      write: (_fd, data) => host.output(decoder.decode(data, { stream: true })),
      nowMs: () => elapsedMs(),
    },
    imports.filter((i) => i.module === "wasi_snapshot_preview1").map((i) => i.name),
  );
  const instance = await WebAssembly.instantiate(module, { firmlab, wasi_snapshot_preview1: wasi } as WebAssembly.Imports);
  const exported = instance.exports["memory"];
  if (!(exported instanceof WebAssembly.Memory)) throw new Error("the program exports no memory");
  memory = exported;
  const start = instance.exports["_start"];
  if (typeof start !== "function") throw new Error("the program has no _start");
  try {
    if (suspending) await suspending.promising(start)();
    else (start as () => void)();
    return { kind: "exit", code: 0 };
  } catch (error) {
    if (error instanceof WasiExit) return { kind: "exit", code: error.code };
    if (error instanceof Stop) return { kind: "stopped" };
    if (error instanceof TimeLimit) return { kind: "time-limit" };
    return { kind: "trap", message: error instanceof Error ? error.message : String(error) };
  } finally {
    const rest = decoder.decode();
    if (rest) host.output(rest);
  }
}
