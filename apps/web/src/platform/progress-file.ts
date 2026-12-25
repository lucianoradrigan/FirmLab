import * as z from "zod/mini";
import { renamedKey } from "@/lib/legacy-keys";

// The reader's progress as a file (Etapa 12.5): to move to another laptop, to keep it before
// clearing the browser, or to hand it in. Everything the guide remembers lives in this browser's
// localStorage under the "esp-" and "firmlab" keys; the file carries those, nothing else.
//
// Left out on purpose: where the services run ("firmlab-server": a file passed around must not
// be able to send a student's code to another server) and the boards list the API sent (it is the
// server's data, fetched again). Importing writes only allowed keys, each a JSON value, and every
// store already parses what it reads, so a hand-edited file falls back to defaults, never breaks.
//
// Files exported before the rename (Etapa 13.1: format "embedded-ia-progress", old key names) load
// too: their keys are written under the new names.

const FORMAT = "firmlab-progress";
const LEGACY_FORMAT = "embedded-ia-progress";
const MAX_BYTES = 2 * 1024 * 1024;
const NOT_PROGRESS = new Set(["firmlab-server", "firmlab-user-boards"]);

export const isProgressKey = (key: string): boolean =>
  (key.startsWith("esp-") || key.startsWith("firmlab")) && !NOT_PROGRESS.has(key);

const ProgressFile = z.object({
  format: z.union([z.literal(FORMAT), z.literal(LEGACY_FORMAT)]),
  version: z.literal(1),
  exported: z.string(),
  data: z.record(z.string(), z.string()),
});
export type ProgressFile = z.infer<typeof ProgressFile>;

/** Every progress key of `storage`, as a file object. */
export function exportProgress(storage: Storage, now: Date = new Date()): ProgressFile {
  const data: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === null || !isProgressKey(key)) continue;
    const value = storage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return { format: FORMAT, version: 1, exported: now.toISOString(), data };
}

export type ImportResult = { readonly ok: true; readonly keys: number } | { readonly ok: false; readonly reason: "too-big" | "not-json" | "not-progress" | "no-room" };

/**
 * Writes a progress file's keys into `storage`. Keys outside the progress set and values that are
 * not JSON are skipped; nothing is written unless the whole file is a progress file and fits: the
 * browser gives a page about 5 MB, and the keys already here stay as they were when it does not.
 */
export function importProgress(storage: Storage, text: string): ImportResult {
  if (text.length > MAX_BYTES) return { ok: false, reason: "too-big" };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "not-json" };
  }
  const file = ProgressFile.safeParse(raw);
  if (!file.success) return { ok: false, reason: "not-progress" };
  const before = new Map<string, string | null>();
  for (const [stored, value] of Object.entries(file.data.data)) {
    const key = renamedKey(stored) ?? stored;
    if (!isProgressKey(key)) continue;
    try {
      JSON.parse(value);
    } catch {
      continue;
    }
    if (!before.has(key)) before.set(key, storage.getItem(key));
    try {
      storage.setItem(key, value);
    } catch {
      for (const added of before.keys()) storage.removeItem(added);
      for (const [had, old] of before) if (old !== null) storage.setItem(had, old);
      return { ok: false, reason: "no-room" };
    }
  }
  return { ok: true, keys: before.size };
}

/** The file name for a download: firmlab-progress-2026-12-07.json. */
export const progressFileName = (now: Date = new Date()): string =>
  `firmlab-progress-${now.toISOString().slice(0, 10)}.json`;
