// Test inputs made from a seed (C2.6): the same ones on every run, so a failure can be repeated from
// the case it names. `mutate` breaks a valid document in the ways a hand-edited or damaged file is.

/** mulberry32. */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Random = () => number;
export const int = (r: Random, from: number, to: number): number => from + Math.floor(r() * (to - from + 1));
export const pick = <T>(r: Random, items: readonly T[]): T => items[Math.floor(r() * items.length)] as T;

const ODD_NUMBERS = [0, -0, -1, 0.5, 1e-9, 255, 256, 65_535, 2 ** 31, -(2 ** 31), 2 ** 53, 1e21, 1e308, Number.NaN, Number.POSITIVE_INFINITY];
const ODD_TEXTS = ["", " ", "0", "\u0000", "\ud800", "é", "💡", "__proto__", "constructor", "toString", "../../x", "<script>", "a".repeat(5000), "\r\n", '"', ",", ";"];

/** Anything a JSON file could hold, and a few values it could not. */
export function anyValue(r: Random, depth = 0): unknown {
  const kind = int(r, 0, depth > 2 ? 4 : 6);
  if (kind === 0) return pick(r, ODD_NUMBERS);
  if (kind === 1) return pick(r, ODD_TEXTS);
  if (kind === 2) return r() < 0.5;
  if (kind === 3) return null;
  if (kind === 4) return int(r, -300, 300);
  if (kind === 5) return Array.from({ length: int(r, 0, 4) }, () => anyValue(r, depth + 1));
  return Object.fromEntries(Array.from({ length: int(r, 0, 4) }, () => [pick(r, ODD_TEXTS), anyValue(r, depth + 1)]));
}

/** A copy of `value` with one to three places changed, removed, repeated or added. */
export function mutate(r: Random, value: unknown): unknown {
  let out = structuredClone(value);
  for (let n = int(r, 1, 3); n > 0; n--) out = mutateOnce(r, out);
  return out;
}

function mutateOnce(r: Random, value: unknown): unknown {
  if (typeof value !== "object" || value === null || r() < 0.08) return anyValue(r);
  const keys = Object.keys(value);
  if (Array.isArray(value)) {
    const i = int(r, 0, Math.max(0, keys.length - 1));
    const how = r();
    if (how < 0.15) return value.toSpliced(i, 1);
    if (how < 0.3) return value.toSpliced(i, 0, structuredClone(value[i]));
    if (how < 0.4 || keys.length === 0) return [...value, anyValue(r)];
    return value.with(i, mutateOnce(r, value[i]));
  }
  const key = keys.length > 0 ? pick(r, keys) : "";
  const { [key]: old, ...rest } = value as Record<string, unknown>;
  const how = r();
  if (how < 0.15) return rest;
  if (how < 0.25) return { ...value, [pick(r, ODD_TEXTS)]: anyValue(r) };
  return { ...value, [key]: mutateOnce(r, old) };
}

/** A text with a few characters lost, repeated or replaced: a file cut or edited by hand. */
export function garble(r: Random, text: string): string {
  let out = text;
  for (let n = int(r, 1, 4); n > 0; n--) {
    const i = int(r, 0, out.length);
    const j = Math.min(out.length, i + int(r, 0, 12));
    const how = r();
    out = how < 0.3 ? out.slice(0, i) + out.slice(j) : how < 0.5 ? out.slice(0, j) + out.slice(i) : how < 0.9 ? out.slice(0, i) + pick(r, ODD_TEXTS) + out.slice(i) : out.slice(0, i);
  }
  return out;
}
