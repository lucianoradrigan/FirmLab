import { createWebSocketAdapter, type EmulatorAdapter, type SocketLike } from "@embedded-ia/sim-core";
import { workerSocket } from "@embedded-ia/sim-core/avr";
import { useEffect, useRef, useState } from "react";
import {
  type BuildResult,
  buildFirmware,
  emulatorSocketUrl,
  RunnerError,
} from "@/domain/emulator/runner-api";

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
 * this device; anything else in QEMU or Renode behind the runner's WebSocket.
 */
function connectionFor(build: BuildResult): () => SocketLike {
  if (build.format === "hex")
    return () => workerSocket(new Worker(new URL("./avr.worker.ts", import.meta.url), { type: "module" }));
  return () => new WebSocket(emulatorSocketUrl());
}

/**
 * Compiles the student's code on the runner and runs it in the board's emulator, behind the same
 * SimAdapter contract as the behavioral simulators (packages/sim-core). `connect` subscribes to a
 * new session before it starts, so it sees the boot output. One session at a time per widget:
 * running again, or leaving the page, closes the previous one (and the server kills its container).
 */
export function useEmulator(board: string, connect: (adapter: EmulatorAdapter) => void) {
  const [phase, setPhase] = useState<EmulatorPhase>({ kind: "idle" });
  // Simulated time against the wall clock (1 = real time), when the emulator reports it.
  const [speed, setSpeed] = useState<number | null>(null);
  const adapter = useRef<EmulatorAdapter | null>(null);
  const pending = useRef<AbortController | null>(null);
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
  };

  useEffect(() => close, []);

  async function run(lab: string, files: Readonly<Record<string, string>>) {
    close();
    const controller = new AbortController();
    pending.current = controller;
    setPhase({ kind: "building" });
    let build: BuildResult;
    try {
      build = await buildFirmware({ board, lab, files }, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setPhase({ kind: "failed", reason: reasonOf(error) });
      return;
    }
    if (controller.signal.aborted) return;
    if (!build.ok || build.firmware === null) {
      setPhase({ kind: "build-failed", build });
      return;
    }

    const session = createWebSocketAdapter(connectionFor(build));
    adapter.current = session;
    setSpeed(null);
    session.onSpeed((ratio) => {
      if (adapter.current === session) setSpeed(ratio);
    });
    latestConnect.current(session);
    session.onStatus((status) => {
      if (adapter.current !== session) return;
      if (status.state === "halted" || status.state === "error")
        setPhase({ kind: "stopped", build, reason: status.reason });
      else if (status.state === "running")
        setPhase({ kind: "running", build, peripherals: session.peripherals() });
    });
    setPhase({ kind: "starting", build });
    try {
      // The worker fetches from its own location: give it the firmware's full address.
      const url = build.format === "hex" ? new URL(build.firmware, document.baseURI).href : build.firmware;
      await session.load({ kind: "firmware", board, format: build.format, url });
    } catch {
      // onStatus already moved the phase to "stopped" with the reason
    }
  }

  function stop() {
    const current = phase;
    close();
    if ("build" in current) setPhase({ kind: "stopped", build: current.build, reason: "stopped" });
    else setPhase({ kind: "idle" });
  }

  return {
    phase,
    speed,
    run,
    stop,
    reset: () => adapter.current?.reset(),
    writeSerial: (text: string) => adapter.current?.writeSerial(text),
    setInput: (pin: string, value: number) => adapter.current?.setInput(pin, value),
  };
}
