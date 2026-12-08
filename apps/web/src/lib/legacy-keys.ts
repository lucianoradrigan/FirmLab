// The platform was called "Embedded IA" before FirmLab (Etapa 13.1). What a student saved in this
// browser under the old key names is copied once to the new ones when the app starts; the old keys
// stay, so going back to an older version loses nothing.

/** The old key prefix, and the one that replaced it. */
export const LEGACY_PREFIX = "embedded-ia";
export const KEY_PREFIX = "firmlab";

/** The new name of an old key ("embedded-ia-board" → "firmlab-board"), or null if it is not old. */
export const renamedKey = (key: string): string | null =>
  key.startsWith(LEGACY_PREFIX) ? KEY_PREFIX + key.slice(LEGACY_PREFIX.length) : null;

/** Copies every old key to its new name, unless the new one exists. Returns how many it copied. */
export function migrateLegacyKeys(storage: Storage): number {
  const old: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && renamedKey(key) !== null) old.push(key);
  }
  let copied = 0;
  for (const key of old) {
    const next = renamedKey(key);
    const value = storage.getItem(key);
    if (next === null || value === null || storage.getItem(next) !== null) continue;
    storage.setItem(next, value);
    copied++;
  }
  return copied;
}
