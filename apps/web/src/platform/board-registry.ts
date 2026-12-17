// Every board in packs/boards/<id>/, validated once at start-up. Adding a board is adding a folder:
// this file finds it by glob, so no code changes (docs/arquitectura.md §2). A folder holds either a board pack
// (board.json in the pack format) or a board kit (`"kit": 1`, with pins.csv, its pictures and model,
// and an optional platform.json with its tracks and callouts: Etapa 11.1, docs/board-kit.md §5.1).
import { BoardPackSchema } from "@firmlab/pack-schema/board";
import { type BoardKit, type KitPin, readKit } from "@firmlab/pack-schema/kit";
import { gitKitBoard } from "@firmlab/pack-schema/platform";
import * as z from "zod/mini";
import type { Board } from "@/domain/board";
import { MCUS } from "./mcu-registry";
import { userBoards } from "./user-boards";

// "_template" is a board kit to copy, not a pack (docs/board-kit.md).
const PACKS = import.meta.glob<unknown>(["../../../../packs/boards/*/board.json", "!../../../../packs/boards/_*/board.json"], {
  eager: true,
  import: "default",
});

const KIT_PINS = import.meta.glob<string>(["../../../../packs/boards/*/pins.csv", "!../../../../packs/boards/_*/pins.csv"], {
  eager: true,
  query: "?raw",
  import: "default",
});
const KIT_PLATFORM = import.meta.glob<unknown>("../../../../packs/boards/*/platform.json", { eager: true, import: "default" });
// A kit's pictures and model, served as assets (hashed in the build).
const KIT_FILES = import.meta.glob<string>(
  ["../../../../packs/boards/*/images/*", "../../../../packs/boards/*/models/*", "!../../../../packs/boards/_*/**"],
  { eager: true, query: "?url", import: "default" },
);

const isKit = (json: unknown): boolean => typeof json === "object" && json !== null && "kit" in json;

/** A kit in packs/boards/<id>/: its pins, platform.json and file URLs, looked up by folder. */
export function loadKitBoard(
  folder: string,
  json: unknown,
  pins: Readonly<Record<string, string>> = KIT_PINS,
  platform: Readonly<Record<string, unknown>> = KIT_PLATFORM,
  files: Readonly<Record<string, string>> = KIT_FILES,
): Board {
  const base = `../../../../packs/boards/${folder}/`;
  const csv = pins[`${base}pins.csv`];
  if (csv === undefined) throw new Error(`Board kit packs/boards/${folder} has no pins.csv`);
  return gitKitBoard(folder, json, csv, platform[`${base}platform.json`], MCUS, (path) => {
    const url = files[`${base}${path}`];
    if (!url) throw new Error(`Board kit packs/boards/${folder}: no file ${path}`);
    return url;
  });
}

/**
 * A pack's own model file (`model3d.src` relative to its folder, e.g. "models/board.glb", like the
 * Raspberry Pis' from tools/board3d) becomes the asset's URL, and so does its `fallback`; absolute
 * URLs are left alone.
 */
function withFiles(board: Board, folder: string, files: Readonly<Record<string, string>> = KIT_FILES): Board {
  if (!("src" in board.model3d)) return board;
  const resolve = (path: string): string => {
    if (/^(\/|[a-z]+:)/i.test(path)) return path;
    const url = files[`../../../../packs/boards/${folder}/${path}`];
    if (!url) throw new Error(`Board pack packs/boards/${folder}: no file ${path}`);
    return url;
  };
  const { src, fallback, lite } = board.model3d;
  return {
    ...board,
    model3d: { ...board.model3d, src: resolve(src), ...(fallback ? { fallback: resolve(fallback) } : {}), ...(lite ? { lite: resolve(lite) } : {}) },
  };
}

/** Parse every pack and kit; a broken one fails loudly with its path, not three screens later. */
export function loadBoards(packs: Readonly<Record<string, unknown>>): ReadonlyMap<string, Board> {
  const boards = new Map<string, Board>();
  for (const [path, json] of Object.entries(packs)) {
    const kitFolder = isKit(json) ? /\/boards\/([^/]+)\/board\.json$/.exec(path)?.[1] : undefined;
    if (kitFolder) {
      const board = loadKitBoard(kitFolder, json);
      boards.set(board.id, board);
      continue;
    }
    const parsed = BoardPackSchema.safeParse(json);
    if (!parsed.success) throw new Error(`Invalid board pack ${path}:\n${z.prettifyError(parsed.error)}`);
    const folder = /\/boards\/([^/]+)\/board\.json$/.exec(path)?.[1];
    if (folder !== parsed.data.id)
      throw new Error(`Board pack ${path} has id "${parsed.data.id}"; it must match its folder`);
    boards.set(parsed.data.id, withFiles(parsed.data, folder));
  }
  return boards;
}

export const BOARDS = loadBoards(PACKS);

/** The board the course starts on (the ESP32-S3 DevKitC-1 of esp-labs). */
export const DEFAULT_BOARD_ID = "esp32-s3-devkitc1";

/** A pack, or a board added through the API (once its list arrived). */
export const getBoard = (id: string): Board | undefined => BOARDS.get(id) ?? userBoards.get().boards.get(id);

/** Whether a board came from the API (it can be removed there), not from packs/boards. */
export const isUserBoard = (id: string): boolean => !BOARDS.has(id) && userBoards.get().boards.has(id);

/** The pack a track's labs are written on (the first in pack order that lists it). */
export function labBoard(track: string): Board {
  const board = [...BOARDS.values()].find((b) => (b.tracks as readonly string[]).includes(track));
  if (!board) throw new Error(`No board pack lists the track "${track}"`);
  return board;
}

/** The first pack built on a microcontroller: where that MCU's reference documents are listed. */
export function packForMcu(mcu: string): Board {
  const board = [...BOARDS.values()].find((b) => b.mcu === mcu);
  if (!board) throw new Error(`No board pack uses the microcontroller "${mcu}"`);
  return board;
}

const fallback = BOARDS.get(DEFAULT_BOARD_ID);
if (!fallback) throw new Error(`Missing default board pack packs/boards/${DEFAULT_BOARD_ID}`);
export const defaultBoard: Board = fallback;

/**
 * Etapa 20.5/20.6: a kit board's own facts that the board pack leaves out: each pin's header,
 * place and note (pins.csv), and each header's position in mm. Undefined for a pack board.
 */
export function kitOf(id: string): { readonly kit: BoardKit; readonly pins: readonly KitPin[] } | undefined {
  const base = `../../../../packs/boards/${id}/`;
  const json = PACKS[`${base}board.json`];
  const csv = KIT_PINS[`${base}pins.csv`];
  if (!isKit(json) || csv === undefined) return undefined;
  return readKit(json, csv) ?? undefined;
}

/** A pin's note in its kit (pins.csv), by MCU pin or label. */
export const kitPinNote = (board: string, pin: string): string | undefined =>
  kitOf(board)?.pins.find((p) => p.mcuPin === pin || p.label === pin || p.mcuPin === `GPIO${pin}`)?.notes;
