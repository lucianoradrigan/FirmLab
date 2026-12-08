import * as z from "zod/mini";

// The reader's progress as a file (Etapa 12.5): to move to another laptop, to keep it before
// clearing the browser, or to hand it in. Everything the guide remembers lives in this browser's
// localStorage under the "esp-" and "embedded-ia" keys; the file carries those, nothing else.
//
// Left out on purpose: where the services run ("embedded-ia-server": a file passed around must not
// be able to send a student's code to another server) and the boards list the API sent (it is the
// server's data, fetched again). Importing writes only allowed keys, each a JSON value, and every
// store already parses what it reads, so a hand-edited file falls back to defaults, never breaks.

const FORMAT = "embedded-ia-progress";
const MAX_BYTES = 2 * 1024 * 1024;
const NOT_PROGRESS = new Set(["embedded-ia-server", "embedded-ia-user-boards"]);

export const isProgressKey = (key: string): boolean =>
  (key.startsWith("esp-") || key.startsWith("embedded-ia")) && !NOT_PROGRESS.has(key);

const ProgressFile = z.object({
  format: z.literal(FORMAT),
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

export type ImportResult = { readonly ok: true; readonly keys: number } | { readonly ok: false; readonly reason: "too-big" | "not-json" | "not-progress" };

/**
 * Writes a progress file's keys into `storage`. Keys outside the progress set and values that are
 * not JSON are skipped; nothing is written unless the whole file is a progress file.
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
  let keys = 0;
  for (const [key, value] of Object.entries(file.data.data)) {
    if (!isProgressKey(key)) continue;
    try {
      JSON.parse(value);
    } catch {
      continue;
    }
    storage.setItem(key, value);
    keys++;
  }
  return { ok: true, keys };
}

/** The file name for a download: embedded-ia-progress-2026-12-07.json. */
export const progressFileName = (now: Date = new Date()): string =>
  `embedded-ia-progress-${now.toISOString().slice(0, 10)}.json`;
