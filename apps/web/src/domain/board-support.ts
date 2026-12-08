import type { Board } from "./board";

/**
 * How far the platform can take a board (docs/board-kit.md §3):
 * - catalog: in the gallery, with its pinout, 3D model and documents;
 * - simulated: the in-browser simulators run its labs;
 * - emulated: "Compile and run" builds the real firmware and runs it in QEMU or Renode.
 * Each level needs the one before. Only what the pack declares tested counts.
 */
export type SupportLevel = "catalog" | "simulated" | "emulated";

export const SUPPORT_LEVELS: readonly SupportLevel[] = ["catalog", "simulated", "emulated"];

export function supportLevel(board: Board): SupportLevel {
  const { behavioral, emulator } = board.simulation;
  if (!behavioral) return "catalog";
  return emulator && Object.values(emulator.peripherals).includes("ok") ? "emulated" : "simulated";
}

/** Whether a board reaches a level (a badge per level it reaches). */
export const reaches = (board: Board, level: SupportLevel): boolean =>
  SUPPORT_LEVELS.indexOf(supportLevel(board)) >= SUPPORT_LEVELS.indexOf(level);
