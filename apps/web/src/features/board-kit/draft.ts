// The Add-a-board wizard's draft: a board kit being written (docs/board-kit.md). Pure logic, so it
// is tested without a browser: the first draft, file paths, reading and writing a kit ZIP.
import type { BoardKitSchema, KitFile } from "@embedded-ia/pack-schema/kit";
import { strFromU8, strToU8, unzipSync, zipSync } from "three/addons/libs/fflate.module.js";
import type * as z from "zod/mini";

/** board.json as the wizard edits it: the kit's input shape, checked by validateKit. */
export type KitBoard = z.input<typeof BoardKitSchema>;

export interface KitDraft {
  readonly board: KitBoard;
  readonly pinsCsv: string;
  /** The kit's other files, by their path in the kit. */
  readonly files: Readonly<Record<string, Blob>>;
  /** What validateKit needs to know about each file (size, pixels). */
  readonly measured: Readonly<Record<string, KitFile>>;
}

export const PINS_HEADER = "header,position,row,col,label,mcu_pin,type,voltage,notes";

export function emptyDraft(mcu: string): KitDraft {
  return {
    board: {
      kit: 1,
      id: "",
      name: "",
      vendor: "",
      revision: "A",
      type: "custom",
      mcu,
      description: "",
      dimensions: { width: 50, height: 30 },
      license: "CC-BY-4.0",
      headers: [{ id: "J1", rows: 1, pitch_mm: 2.54, side: "left", position: { x: 2.54, y: 2.54 } }],
      onboard: [],
      images: { top: { file: "", license: "CC-BY-4.0" } },
      documents: [],
      toolchains: [],
    },
    pinsCsv: `${PINS_HEADER}\n`,
    files: {},
    measured: {},
  };
}

/** A board id from its name: "My Sensor Node v2" → "my-sensor-node-v2". */
export function slug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** A path inside the kit for an uploaded file: a folder and a safe version of its name. */
export function kitPath(folder: string, fileName: string): string {
  const name = fileName.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  const base = slug(dot > 0 ? name.slice(0, dot) : name) || "file";
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  return `${folder}/${base}${ext ? `.${ext}` : ""}`;
}

/** The draft with one file added (or replaced), and the files board.json no longer names dropped. */
export function withFile(draft: KitDraft, path: string, blob: Blob, measured: KitFile, board: KitBoard): KitDraft {
  return prune({ ...draft, board, files: { ...draft.files, [path]: blob }, measured: { ...draft.measured, [path]: measured } });
}

/** Keeps only the files board.json names. */
export function prune(draft: KitDraft): KitDraft {
  const b = draft.board;
  const named = new Set(
    [b.images.top.file, b.images.bottom?.file, b.model?.file, ...(b.documents ?? []).map((d) => d.file)].filter(
      (f): f is string => Boolean(f),
    ),
  );
  const keep = <T,>(record: Readonly<Record<string, T>>) =>
    Object.fromEntries(Object.entries(record).filter(([path]) => named.has(path)));
  return { ...draft, files: keep(draft.files), measured: keep(draft.measured) };
}

/**
 * A ZIP of flat paths. Each file is copied into this realm's Uint8Array first: fflate tells a file
 * from a folder with instanceof, and bytes from another realm (a TextEncoder's, in tests) would
 * become folders.
 */
export function zipFiles(files: Readonly<Record<string, ArrayLike<number>>>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, data]) => [path, Uint8Array.from(data)])), { level: 6 });
}

/** The kit as a ZIP: board.json, pins.csv and its files, ready to upload or to commit as a pack. */
export async function zipDraft(draft: KitDraft): Promise<Uint8Array> {
  const entries: Record<string, Uint8Array> = {
    "board.json": strToU8(`${JSON.stringify(draft.board, null, 2)}\n`),
    "pins.csv": strToU8(draft.pinsCsv),
  };
  for (const [path, blob] of Object.entries(draft.files)) entries[path] = new Uint8Array(await blob.arrayBuffer());
  return zipFiles(entries);
}

export class KitZipError extends Error {}

/** A kit ZIP back into a draft (its files still to be measured). A single top folder is removed. */
export function unzipKit(bytes: Uint8Array): { board: unknown; pinsCsv: string; files: Record<string, Blob> } {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new KitZipError("not-zip");
  }
  const paths = Object.keys(entries).filter((p) => !p.endsWith("/") && !p.startsWith("__MACOSX/"));
  const roots = new Set(paths.map((p) => p.split("/")[0]));
  const strip = !paths.includes("board.json") && roots.size === 1 ? `${[...roots][0]}/` : "";
  const files: Record<string, Blob> = {};
  let board: unknown;
  let pinsCsv = `${PINS_HEADER}\n`;
  for (const full of paths) {
    const path = full.slice(strip.length);
    const data = entries[full];
    if (!data || path.split("/").some((part) => part === ".." || part.startsWith("."))) continue;
    if (path === "board.json") {
      try {
        board = JSON.parse(strFromU8(data));
      } catch {
        throw new KitZipError("bad-board-json");
      }
    } else if (path === "pins.csv") pinsCsv = strFromU8(data);
    else files[path] = new Blob([data.slice()]);
  }
  if (board === undefined) throw new KitZipError("no-board-json");
  return { board, pinsCsv, files };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const records = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : []);

/**
 * An imported board.json as a draft the wizard can show, even when it is wrong: the lists and
 * objects the steps walk through are made sure to be lists and objects; everything else is kept
 * as it came, and validateKit reports it at its step.
 */
export function looseBoard(raw: unknown, mcu: string): KitBoard {
  const base = emptyDraft(mcu).board;
  if (!isRecord(raw)) return base;
  const images = isRecord(raw.images) ? raw.images : {};
  const top = isRecord(images.top) ? images.top : {};
  const headers = records(raw.headers).map((h) => ({ ...h, position: isRecord(h.position) ? h.position : { x: 0, y: 0 } }));
  const loose: Record<string, unknown> = {
    ...base,
    ...raw,
    dimensions: isRecord(raw.dimensions) ? raw.dimensions : base.dimensions,
    headers: headers.length ? headers : base.headers,
    onboard: records(raw.onboard),
    documents: records(raw.documents),
    toolchains: records(raw.toolchains),
    images: { ...images, top: { file: "", license: "", ...top } },
  };
  if ("model" in raw && !isRecord(raw.model)) delete loose.model;
  if ("emulator" in raw && !isRecord(raw.emulator)) delete loose.emulator;
  if (isRecord(loose.emulator) && !isRecord(loose.emulator.peripherals)) loose.emulator = { ...loose.emulator, peripherals: {} };
  // The shapes the steps rely on are in place above; the values are checked by validateKit.
  return loose as KitBoard;
}
