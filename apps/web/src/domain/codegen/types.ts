import type { BlockPack } from "@firmlab/pack-schema/block";
import type { Family } from "./plan";

/** What the generator reads besides the project: the block library's files and the firmware templates. */
export interface Sources {
  /** A block's pack. */
  blockMeta(id: string): BlockPack | undefined;
  /** A block's files by path inside its folder ("include/bme688.h", "bme688.c"). */
  blockFiles(id: string): Readonly<Record<string, string>> | undefined;
  /** A file of packs/firmware/<board>/ ("src/main.c"). */
  template(board: string, path: string): string | undefined;
}

/** One board's generated project. */
export interface GeneratedBoard {
  readonly board: string;
  readonly family: Family;
  /** The folder in the zip: the board id. */
  readonly dir: string;
  /** The file a student reads first (app_main.c, the sketch, main.py). */
  readonly main: string;
  /** Path inside `dir` → text. */
  readonly files: Readonly<Record<string, string>>;
  /** Blocks of the library it includes. */
  readonly blocks: readonly string[];
  /** What the generator could not write and says so in LEEME.md. */
  readonly notes: readonly string[];
}

export type GenerateResult =
  | { readonly ok: true; readonly boards: readonly GeneratedBoard[]; readonly skipped: readonly string[] }
  | { readonly ok: false; readonly errors: readonly string[] };
