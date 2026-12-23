import { createWebSocketAdapter, type EmulatorAdapter, Playback, type SocketLike } from "@firmlab/sim-core";
import { type Capabilities, PROTOCOL_VERSION } from "@firmlab/sim-core/protocol";
import type { I2cExtras, I2cModelName, TimingMode } from "@firmlab/sim-core/sensors";
import { workerSocket } from "@firmlab/sim-core/avr";
import { useEffect, useRef, useState } from "react";
import {
  type BuildResult,
  buildFirmware,
  emulatorSocketUrl,
  RunnerError,
} from "@/domain/emulator/runner-api";
import { PYTHON_BOARDS } from "@/domain/emulator/pins";
import { type WasmLab, wasmLabOf } from "@/domain/emulator/wasm-labs";
import { PI_REVISION } from "./pi/pi-board";
import type { PiProgram } from "./pi/pi-engine";
import { pyodideIndex } from "./pi/pyodide-version";
import { PREBUILT_WASM } from "./wasm/prebuilt";

/** Where a compile-and-run is: each phase carries what the panel shows for it. */
export type EmulatorPhase =
  | { readonly kind: "idle" }
  | { readonly kind: "building" }
  | { readonly kind: "build-failed"; readonly build: BuildResult }
  | { readonly kind: "starting"; readonly build: BuildResult }
  | {
      readonly kind: "running";
      readonly build: BuildResult;
      readonly peripherals: ReturnType<EmulatorAdapter["peripherals"]>;
    }
  | { readonly kind: "stopped"; readonly build: BuildResult; readonly reason: string }
  | { readonly kind: "failed"; readonly reason: string };

const reasonOf = (error: unknown): string => (error instanceof RunnerError ? error.reason : "unreachable");

/**
 * Where a compiled firmware runs: an Intel HEX (the Arduino Uno) in avr8js in a Web Worker on
 * this device; a Pi's Python program in Pyodide in a Web Worker (Etapa 14.3); anything else in
 * QEMU or Renode behind the runner's WebSocket. Closing a worker's socket terminates the worker:
 * that is how Stop cuts a Python `while True`.
 */
/** How long a Pi program has to end on Stop before its worker is terminated anyway. */
const STOP_GRACE_MS = 1000;

function connectionFor(build: BuildResult): () => SocketLike {
  if (build.format === "hex")
    return () => workerSocket(new Worker(new URL("./avr.worker.ts", import.meta.url), { type: "module" }));
  if (build.format === "py")
    return () =>
      workerSocket(new Worker(new URL("./pi/pi.worker.ts", import.meta.url), { type: "module" }), {
        // Etapa 15.3: Python ends as with Ctrl+C before its worker goes, so Firefox logs nothing.
        stop: { message: JSON.stringify({ v: PROTOCOL_VERSION, type: "stop" }), graceMs: STOP_GRACE_MS },
      });
  // Etapa 17.5: an ESP32 sensor lab as WebAssembly; Stop ends it at its next delay, or goes.
  if (build.format === "wasm")
    return () =>
      workerSocket(new Worker(new URL("./wasm.worker.ts", import.meta.url), { type: "module" }), {
        stop: { message: JSON.stringify({ v: PROTOCOL_VERSION, type: "stop" }), graceMs: STOP_GRACE_MS },
      });
  return () => new WebSocket(emulatorSocketUrl());
}

/** An unchanged ESP32 sensor lab needs no build: its reference .wasm ships with the guide. */
function prebuiltWasm(board: string, lab: string, wasm: WasmLab): BuildResult {
  return {
    id: "",
    board,
    lab,
    format: "wasm",
    ok: true,
    timedOut: false,
    ms: 0,
    log: "",
    diagnostics: [],
    firmware: new URL(PREBUILT_WASM[wasm.block], document.baseURI).href,
  };
}

/** Etapa 23.3: a part's example on the Uno, already compiled (its .hex ships with the guide). */
function prebuiltHex(board: string, lab: string, url: string): BuildResult {
  return { id: "", board, lab, format: "hex", ok: true, timedOut: false, ms: 0, log: "", diagnostics: [], firmware: url };
}

/**
 * A Pi's program needs no build: the "build" is the files themselves, handed to the worker as a
 * blob (with where Pyodide is served and the board's revision for gpiozero).
 */
function pythonBuild(board: string, lab: string, files: Readonly<Record<string, string>>): BuildResult {
  const entry = "main.py" in files ? "main.py" : (Object.keys(files).find((f) => f.endsWith(".py")) ?? "main.py");
  const program: PiProgram = {
    files: { ...files },
    entry,
    index: pyodideIndex(document.baseURI),
    revision: PI_REVISION[board] ?? "c04170",
  };
  const blob = new Blob([JSON.stringify(program)], { type: "application/json" });
  return {
    id: "",
    board,
    lab,
    format: "py",
    ok: true,
    timedOut: false,
    ms: 0,
    log: "",
    diagnostics: [],
    firmware: URL.createObjectURL(blob),
  };
}

/**
 * Compiles the student's code on the runner and runs it in the board's emulator, behind the same
 * SimAdapter contract as the behavioral simulators (packages/sim-core). `connect` subscribes to a
 * new session before it starts, so it sees the boot output. One session at a time per widget:
 * running again, or leaving the page, closes the previous one (and the server kills its container).
 */
export type EmulatorTime = ReturnType<typeof useEmulator>["time"];

export function useEmulator(board: string, connect: (adapter: EmulatorAdapter) => void) {
  const [phase, setPhase] = useState<EmulatorPhase>({ kind: "idle" });
  // Simulated time against the wall clock (1 = real time), when the emulator reports it.
  const [speed, setSpeed] = useState<number | null>(null);
  // Línea T, T1: the run's recording and where the views are in it (not state: they read it by frame).
  const [playback] = useState(() => new Playback());
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [rate, setRateState] = useState(1);
  const adapter = useRef<EmulatorAdapter | null>(null);
  const pending = useRef<AbortController | null>(null);
  // The last program run, so a Pi's reset runs it again in a fresh interpreter.
  const last = useRef<{ lab: string; files: Readonly<Record<string, string>>; edited: boolean; qemu: boolean } | null>(null);
  const blobUrl = useRef<string | null>(null);
  // `run` is an event handler that awaits: it reads the latest `connect` through a ref.
  const latestConnect = useRef(connect);
  useEffect(() => {
    latestConnect.current = connect;
  });

  const close = () => {
    pending.current?.abort();
    pending.current = null;
    adapter.current?.dispose();
    adapter.current = null;
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    blobUrl.current = null;
  };

  useEffect(() => close, []);

  /**
   * `edited`: an ESP32 sensor lab's code differs from the reference (Etapa 17.5): the runner
   * compiles it; unchanged, the reference .wasm runs. `qemu` (Etapa 27): the sensor lab is built
   * as the whole firmware and runs in QEMU, its I²C going to the same sim-core models.
   */
  async function run(
    lab: string,
    files: Readonly<Record<string, string>>,
    edited = true,
    prebuilt?: string,
    options: { readonly qemu?: boolean } = {},
  ) {
    close();
    const qemu = options.qemu === true;
    last.current = { lab, files, edited, qemu };
    const controller = new AbortController();
    pending.current = controller;
    setPhase({ kind: "building" });
    let build: BuildResult;
    try {
      const wasm = wasmLabOf(lab);
      build = prebuilt
        ? prebuiltHex(board, lab, prebuilt)
        : qemu
        ? await buildFirmware({ board, lab, files, format: "bin" }, controller.signal)
        : PYTHON_BOARDS.has(board)
        ? pythonBuild(board, lab, files)
        : wasm && !edited
          ? prebuiltWasm(board, lab, wasm)
          : await buildFirmware({ board, lab, files }, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setPhase({ kind: "failed", reason: reasonOf(error) });
      return;
    }
    if (build.format === "py") blobUrl.current = build.firmware;
    if (controller.signal.aborted) return;
    if (!build.ok || build.firmware === null) {
      setPhase({ kind: "build-failed", build });
      return;
    }

    const session = createWebSocketAdapter(connectionFor(build));
    adapter.current = session;
    setSpeed(null);
    setCaps(null);
    setRateState(1);
    playback.setRate(1, performance.now());
    playback.restart(performance.now());
    session.onSpeed((ratio) => {
      if (adapter.current !== session) return;
      setSpeed(ratio);
      playback.speed(ratio, performance.now());
    });
    session.onCapabilities((c) => {
      if (adapter.current === session) setCaps(c);
    });
    session.onPin((e) => playback.pin(e, performance.now()));
    session.onDevice((e) => playback.device(e.id, e.state, performance.now()));
    session.onPower((p) => playback.sync(p.at, performance.now()));
    latestConnect.current(session);
    session.onStatus((status) => {
      if (adapter.current !== session) return;
      if (status.state === "halted" || status.state === "error") playback.halt(performance.now());
      if (status.state === "halted" || status.state === "error")
        setPhase({ kind: "stopped", build, reason: status.reason });
      else if (status.state === "running")
        setPhase({ kind: "running", build, peripherals: session.peripherals() });
    });
    setPhase({ kind: "starting", build });
    try {
      // The worker fetches from its own location: give it the firmware's full address.
      const url = build.format === "hex" || build.format === "wasm" ? new URL(build.firmware, document.baseURI).href : build.firmware;
      // (A Pi's blob URL is already absolute.)
      await session.load({ kind: "firmware", board, format: build.format, url });
    } catch {
      // onStatus already moved the phase to "stopped" with the reason
    }
  }

  function stop() {
    const current = phase;
    playback.halt(performance.now());
    close();
    if ("build" in current) setPhase({ kind: "stopped", build: current.build, reason: "stopped" });
    else setPhase({ kind: "idle" });
  }

  return {
    phase,
    speed,
    run,
    stop,
    // A Pi resets by running its program again in a new worker (a busy loop would never read
    // a reset message); the other engines reset their chip.
    reset: () => {
      if ((PYTHON_BOARDS.has(board) || (last.current && wasmLabOf(last.current.lab) && !last.current.qemu)) && last.current)
        void run(last.current.lab, last.current.files, last.current.edited);
      else {
        adapter.current?.reset();
        playback.restart(performance.now());
      }
    },
    /** Línea T, T1: the run in time: what is recorded, where the view is, and the engine's pace. */
    time: {
      playback,
      capabilities: caps,
      rate,
      setRate: (next: number) => {
        adapter.current?.setPace(next);
        playback.setRate(next, performance.now());
        setSpeed(null);
        setRateState(next);
      },
    },
    setI2c: (model: I2cModelName, address: number, values: Readonly<Record<string, number>>, extras?: I2cExtras) =>
      adapter.current?.setI2c(model, address, values, extras),
    writeSerial: (text: string) => adapter.current?.writeSerial(text),
    /** Etapa 18.6: the sensors' times on the running program (the next run takes them from `connect`). */
    setTiming: (mode: TimingMode) => adapter.current?.setTiming(mode),
    setInput: (pin: string, value: number) => adapter.current?.setInput(pin, value),
    /** Etapa 23.2: the control of a part next to the CPU (a distance, a key). */
    deviceInput: (id: string, values: Readonly<Record<string, number>>) => adapter.current?.deviceInput(id, values),
  };
}
