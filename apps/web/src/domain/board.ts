// A board, as its pack describes it (packs/boards/<id>/board.json): pure rules over that data,
// no React. The packs are loaded and validated by src/platform/board-registry.ts.
import type { BoardPack } from "@embedded-ia/pack-schema/board";
import type { PROCEDURAL_MODELS } from "@embedded-ia/pack-schema/constants";
import type { PinSide, PinUse } from "./lesson";

export type Board = BoardPack;

/** A 3D model the web builds in code instead of loading a file. */
export type ProceduralModel = (typeof PROCEDURAL_MODELS)[number];

export type PinClass = "power" | "gnd" | "avoid" | "safe";

/**
 * The pin names of one side of the board, top to bottom. A side with several headers (the Nucleo's
 * CN6 and CN8) lists them one after the other, in the pack's order.
 */
export const boardHeader = (board: Board, side: PinSide): readonly string[] =>
  board.headers.filter((h) => h.side === side).flatMap((h) => h.pins);

/** Power and ground first, then the pins best left alone; everything else is safe to use. */
export function classifyPin(board: Board, pin: string): PinClass {
  const { power, gnd, avoid } = board.pinClasses;
  if (power.includes(pin)) return "power";
  if (gnd.includes(pin)) return "gnd";
  if (avoid.includes(pin)) return "avoid";
  return "safe";
}

/** The label printed next to a pin ("43" → "TX 43"). */
export const pinLabel = (board: Board, pin: string): string => board.pinLabels[pin] ?? pin;

/** Header position of a pin a lesson uses: its explicit index, else its first appearance. */
export const pinIndex = (board: Board, use: PinUse): number =>
  use.idx ?? boardHeader(board, use.side).indexOf(use.pin);

/**
 * Whether the board runs the esp-labs kit (its Arduino tracks, the breadboard wiring, esptool's
 * routine between lessons): the screens that are about that kit ask this, not for a board id.
 */
export const runsEspLabsKit = (board: Board): boolean => board.tracks.includes("intro");

/** Whether the board runs Linux (a Raspberry Pi): its labs are programs started on the board, not firmware. */
export const runsLinux = (board: Board): boolean => board.toolchains.includes("raspberry-pi-os");

/** Microcontrollers (firmware) first, then microprocessors (Linux): the menu stays short as boards are added. */
export function boardGroups(boards: readonly Board[]): { key: "mcu" | "mpu"; boards: readonly Board[] }[] {
  return [
    { key: "mcu" as const, boards: boards.filter((b) => !runsLinux(b)) },
    { key: "mpu" as const, boards: boards.filter((b) => runsLinux(b)) },
  ].filter((g) => g.boards.length);
}
