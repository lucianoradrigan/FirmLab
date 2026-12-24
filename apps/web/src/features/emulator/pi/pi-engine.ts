import { Pacer } from "@firmlab/sim-core";
import { capabilitiesMessage, ClientMessageSchema, I2C_LOG_BATCH, type I2cLogEntry, PACE_MAX, PACE_MIN, PROTOCOL_VERSION, type ServerMessage, UART_BATCH } from "@firmlab/sim-core/protocol";
import type { PyodideAPI } from "pyodide";
import * as z from "zod/mini";
import { hasJspi } from "./jspi";
import { PiBoard } from "./pi-board";

// Etapa 14.3: the Raspberry Pi behind the emulator protocol, run inside a Web Worker. The page
// talks to it exactly as it talks to avr8js or QEMU (createWebSocketAdapter over workerSocket).
// Pyodide runs the student's Python with gpiozero on a mock pin factory; stopping a run closes
// the worker (workerSocket terminates it), which cuts any loop, `while True` included.

/** The wheels shipped with the site, beside Pyodide (apps/web/vendor/pi, sha256 in its README). */
export const PI_WHEELS = ["gpiozero-2.0.1.post3-py3-none-any.whl", "colorzero-2.0-py2.py3-none-any.whl"] as const;

/** What a run on the Pi reaches, as the Pi boards' packs declare it (simulation.emulator). */
export const PI_PERIPHERALS = {
  gpio: "ok",
  pwm: "partial",
  i2c: "partial",
  spi: "partial",
  uart: "partial",
  "1-wire": "missing",
  network: "missing",
} as const;

/** The program the page hands over (a blob URL in the `load` message). */
export const PiProgramSchema = z.object({
  files: z.record(z.string(), z.string()),
  entry: z.string(),
  /** Where Pyodide's files and the wheels are served, ending in "/". */
  index: z.string(),
  /** The board's revision code for gpiozero (pi-board.ts PI_REVISION). */
  revision: z.string(),
});
export type PiProgram = z.infer<typeof PiProgramSchema>;

export interface PiScopeLike {
  postMessage(message: string): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
}

export interface PiDeps {
  loadRuntime(index: string): Promise<PyodideAPI>;
  fetchBytes(url: string): Promise<ArrayBuffer>;
  fetchText(url: string): Promise<string>;
  /** The Python files of ./python, by path (firmlab_pi.py, smbus2.py, spidev.py, serial.py, paho/mqtt/client.py). */
  python: Readonly<Record<string, string>>;
  now(): number;
}

type DeviceMessage = Extract<ServerMessage, { type: "device" }>;

// Output is sent at most this often while a loop runs without pausing, so a busy print loop
// cannot flood the page.
const FLUSH_MS = 40;

/** What Linux holds of a serial port nobody reads (N_TTY_BUF_SIZE, 4096, of the kernel's n_tty.c). */
const TTY_BYTES = 4096;

/** A Python list handed to JS arrives as a proxy: its numbers. */
function numbers(value: unknown): number[] {
  if (Array.isArray(value)) return value.map(Number);
  if (value && typeof value === "object" && "toJs" in value && typeof value.toJs === "function") {
    const out: unknown = value.toJs();
    if ("destroy" in value && typeof value.destroy === "function") value.destroy();
    return Array.isArray(out) ? out.map(Number) : [];
  }
  return [];
}

const RUN = (entry: string) => `
import runpy, sys, traceback, os
_entry = os.path.abspath(${JSON.stringify(entry)})
_status = None
try:
    runpy.run_path(_entry, run_name="__main__")
except KeyboardInterrupt:
    pass
except SystemExit as e:
    if e.code not in (None, 0):
        _status = f"SystemExit: {e.code}"
except BaseException as e:
    tb = e.__traceback__
    while tb is not None and tb.tb_frame.f_code.co_filename != _entry:
        tb = tb.tb_next
    traceback.print_exception(type(e), e, tb or e.__traceback__)
    _status = f"{type(e).__name__}: {e}"
finally:
    sys.stdout.flush()
    sys.stderr.flush()
_status
`;

/** Whether a program imports NumPy (then the worker loads Pyodide's numpy package first). */
export const usesNumpy = (files: Readonly<Record<string, string>>): boolean =>
  Object.entries(files).some(([name, text]) => name.endsWith(".py") && /^\s*(?:import|from)\s+numpy\b/m.test(text));

export function servePi(scope: PiScopeLike, deps: PiDeps): void {
  const post = (message: ServerMessage) => scope.postMessage(JSON.stringify(message));
  const t0 = deps.now();
  // Línea T, T1.3: the program's sleeps follow the page's pace (it is paused at its next one). Out of
  // that, `at` is the wall clock's: `slack` is what the pace took from it or gave it.
  const pacer = new Pacer({ now: deps.now, timer: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) });
  let slack = 0;
  const at = () => Math.round((deps.now() - t0 - slack) * 1000) / 1000;
  let log: I2cLogEntry[] = [];
  let dropped = 0;
  const board = new PiBoard(
    {
      pin: (pin, state) => post({ v: PROTOCOL_VERSION, type: "pin", pin, state, at: at() }),
      i2c: (t) => {
        if (log.length >= I2C_LOG_BATCH) dropped++;
        else log.push({ at: t.atUs / 1000, address: t.address, op: t.op, reg: t.reg, ack: t.ack, bytes: [...t.bytes] });
      },
    },
    deps.now,
  );
  const flushLog = () => {
    if (log.length === 0 && dropped === 0) return;
    post({ v: PROTOCOL_VERSION, type: "i2c-log", entries: log, ...(dropped ? { dropped } : {}) });
    log = [];
    dropped = 0;
  };
  // Línea T, T3.5 and T3.6: the serial ports of serial.py, and what reached them.
  const heard = new Map<string, number[]>();
  const wired = new Set<string>();
  let uartEvents = false;
  let out = "";
  let flushedAt = deps.now();
  let started = false;
  // Etapa 15.3: Stop asks first (the program ends as with Ctrl+C); the page terminates the worker
  // once it answers, or after a grace period.
  let stopping = false;
  let running = false;

  const flush = () => {
    flushedAt = deps.now();
    flushLog();
    for (const { id, state } of board.devices()) post({ v: PROTOCOL_VERSION, type: "device", id, state: { ...state } as DeviceMessage["state"] });
    if (!out) return;
    post({ v: PROTOCOL_VERSION, type: "serial", data: out, at: at() });
    out = "";
  };
  const write = (line: string) => {
    out += `${line}\n`;
    if (deps.now() - flushedAt >= FLUSH_MS) flush();
  };
  const fail = (reason: string) => {
    flush();
    post({ v: PROTOCOL_VERSION, type: "status", state: "error", reason });
  };

  const bridge = {
    pin: (name: string, kind: string, value: number, hz: number) => board.pin(name, kind, value, hz),
    inputs: () => board.inputs(),
    sleep: async (ms: number) => {
      flush();
      const from = deps.now();
      const paced = pacer.rate !== 1;
      await pacer.wait(ms);
      if (paced || pacer.rate !== 1) slack += deps.now() - from - Math.max(0, ms);
    },
    // Etapa 18.5: the simulated clock (seconds) for time.monotonic(), and the end of a sleep.
    now: () => board.clock.seconds(),
    slept: (seconds: number) => board.clock.slept(seconds),
    // undefined, not null: Pyodide turns undefined into None (null would be a JsNull).
    i2c: (address: number, write: unknown, readLength: number) =>
      board.i2c(address, numbers(write), readLength) ?? undefined,
    spi: (bus: number, device: number, outBytes: unknown) => board.spi(bus, device, numbers(outBytes)),
    read_line: () => board.readLine() ?? undefined,
    // The header's UART is always there; a USB one, when the page linked a board to it.
    uart_exists: (port: string) => port === "serial0" || wired.has(port),
    uart_config: (port: string, baud: number, dataBits: number, parity: "none" | "even" | "odd", stopBits: 1 | 2) => {
      if (uartEvents) post({ v: PROTOCOL_VERSION, type: "uart-config", port, baud, dataBits, parity, stopBits, at: at() });
    },
    uart_waiting: (port: string) => heard.get(port)?.length ?? 0,
    uart_read: (port: string, size: number) => heard.get(port)?.splice(0, size) ?? [],
    uart_write: (port: string, bytes: unknown) => {
      const sent = numbers(bytes);
      if (wired.has(port)) for (let i = 0; i < sent.length; i += UART_BATCH) post({ v: PROTOCOL_VERSION, type: "uart-tx", port, bytes: sent.slice(i, i + UART_BATCH), at: at() });
    },
    stopping: () => stopping,
  };

  async function run(program: PiProgram, features: readonly string[] | undefined): Promise<void> {
    running = true;
    uartEvents = features?.includes("uart") === true;
    const py = await deps.loadRuntime(program.index);
    py.setStdout({ batched: write });
    py.setStderr({ batched: write });
    py.FS.mkdirTree("/firmlab/site");
    for (const wheel of PI_WHEELS)
      py.unpackArchive(await deps.fetchBytes(`${program.index}wheels/${wheel}`), "wheel", { extractDir: "/firmlab/site" });
    for (const [name, text] of Object.entries(deps.python)) {
      // paho/mqtt/client.py (Etapa 16.6) is a package: its folders first.
      if (name.includes("/")) py.FS.mkdirTree(`/firmlab/${name.slice(0, name.lastIndexOf("/"))}`);
      py.FS.writeFile(`/firmlab/${name}`, text);
    }
    const home = py.FS.cwd();
    for (const [name, text] of Object.entries(program.files)) {
      const path = `${home}/${name}`;
      py.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
      py.FS.writeFile(path, text);
    }
    py.registerJsModule("_firmlab", bridge);
    // Etapa 18.7 (D4): NumPy only for a program that imports it (RPI-26), from this site.
    if (usesNumpy(program.files)) await py.loadPackage("numpy", { messageCallback: () => {}, errorCallback: write, checkIntegrity: true });
    py.runPython(
      `import sys\nsys.path[:0] = ["/firmlab", "/firmlab/site"]\nimport firmlab_pi\nfirmlab_pi.setup(${JSON.stringify(program.revision)})`,
    );
    post({ v: PROTOCOL_VERSION, type: "ready", engine: "Pyodide", peripherals: { ...PI_PERIPHERALS } });
    // Without JSPI the browser cannot pause Python (jspi.ts).
    const caps = capabilitiesMessage(features, { pause: hasJspi(), rate: hasJspi() ? { min: PACE_MIN, max: PACE_MAX } : null, uartConfig: true });
    if (caps) post(caps);
    const status: unknown = await py.runPythonAsync(RUN(program.entry));
    running = false;
    flush();
    if (stopping) post({ v: PROTOCOL_VERSION, type: "status", state: "halted", reason: "stopped" });
    else if (typeof status === "string") fail(status);
    else post({ v: PROTOCOL_VERSION, type: "status", state: "halted", reason: "program_ended" });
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
      case "load": {
        if (m.format !== "py") {
          fail("the Raspberry Pi runs Python programs");
          return;
        }
        // One program per worker: a new run, or a reset, is a new worker (use-emulator).
        if (started) return;
        started = true;
        deps
          .fetchText(m.url)
          .then((text) => run(PiProgramSchema.parse(JSON.parse(text)), m.features))
          .catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
        return;
      }
      case "reset":
        return;
      case "stop":
        stopping = true;
        pacer.release();
        // Still loading Pyodide, or already ended: nothing to wait for.
        if (!running) post({ v: PROTOCOL_VERSION, type: "status", state: "halted", reason: "stopped" });
        return;
      case "serial":
        for (const line of m.data.split(/(?<=\n)/)) if (line) board.typed(line);
        return;
      case "uart-open":
        if (m.on) wired.add(m.port);
        else wired.delete(m.port);
        return;
      case "uart-rx": {
        const buffer = heard.get(m.port) ?? [];
        // Full: what does not fit is lost, as in the kernel's.
        buffer.push(...m.bytes.slice(0, Math.max(0, TTY_BYTES - buffer.length)));
        heard.set(m.port, buffer);
        return;
      }
      case "input":
        board.setInput(m.pin, m.value);
        return;
      case "i2c":
        board.setI2c(m.model, m.address, m.values, { raw: m.raw, calibration: m.calibration });
        return;
      case "device":
        board.addDevice(m.id, m.model, m.pins, m.options);
        return;
      case "device-input":
        board.deviceInput(m.id, m.values);
        return;
      case "pace":
        pacer.set(m.rate);
        return;
      case "timing":
        board.setTimingMode(m.mode);
        return;
    }
  });
}
