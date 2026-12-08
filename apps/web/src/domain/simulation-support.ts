import type { McuPack } from "@firmlab/pack-schema/mcu";

// Etapa 13.8: one answer to "where does this board run?", for a course board, a student's board
// and a board still being written in the wizard. The chip decides which engine can run it (the
// MCU pack's `emulator`, the chip → engine registry); the board says which of its peripherals were
// tried there. Pure: the caller hands in the MCU packs.

/** The engines FirmLab runs: where each one runs and its name on screen. */
export const ENGINES: Readonly<Record<string, { readonly name: string; readonly runs: "browser" | "server" }>> = {
  avr8js: { name: "avr8js", runs: "browser" },
  "qemu-esp32s3": { name: "QEMU ESP32-S3", runs: "server" },
  "renode-stm32g474": { name: "Renode", runs: "server" },
  // Etapa 14.3: the Pis' Python, not their chip (Pyodide with gpiozero's mock pins).
  "python-mock": { name: "Python (Pyodide)", runs: "browser" },
};

type Status = "ok" | "partial" | "blocks" | "missing";

/** What simulationSupport needs of a board: its MCU and, when it has one, its emulator block. */
export interface SimulationInput {
  readonly mcu: string;
  readonly emulator?: { readonly engine: string; readonly peripherals: Readonly<Record<string, Status>> } | undefined;
}

export interface SimulationSupport {
  /**
   * - board: the board declares the engine and the peripherals tried in it;
   * - chip: its chip runs in an engine, but nothing of this board was tried there yet;
   * - none: no engine runs its chip.
   */
  readonly source: "board" | "chip" | "none";
  /** The engine's id, or null. */
  readonly engine: string | null;
  readonly name: string | null;
  readonly runs: "browser" | "server" | null;
  /** The engine the chip runs in, by the registry (null for none). */
  readonly chipEngine: string | null;
  /** The board names an engine its chip does not run in. */
  readonly mismatch: boolean;
  readonly ok: readonly string[];
  readonly partial: readonly string[];
  readonly missing: readonly string[];
}

export function simulationSupport(board: SimulationInput, mcus: ReadonlyMap<string, McuPack>): SimulationSupport {
  const chipEngine = mcus.get(board.mcu)?.emulator?.engine ?? null;
  const declared = board.emulator?.engine || null;
  const engine = declared ?? chipEngine;
  const info = engine ? ENGINES[engine] : undefined;
  const peripherals = Object.entries(board.emulator?.peripherals ?? {});
  const by = (...s: Status[]) => peripherals.filter(([, v]) => s.includes(v)).map(([k]) => k);
  const ok = declared ? by("ok") : [];
  return {
    source: declared && ok.length ? "board" : engine ? "chip" : "none",
    engine,
    name: info?.name ?? engine,
    runs: info?.runs ?? null,
    chipEngine,
    mismatch: declared !== null && chipEngine !== null && declared !== chipEngine,
    ok,
    partial: declared ? by("partial") : [],
    missing: declared ? by("blocks", "missing") : [],
  };
}
