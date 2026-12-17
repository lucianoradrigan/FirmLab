// Etapa 20.6: the Raspberry Pis' 40-pin header from their mechanical facts (packs/boards/*/
// mechanical.json, read from the official drawings), for the 3D assembly's wires.
import type { PiHeader } from "@/domain/assembly/assembly";

const MECH = import.meta.glob<unknown>("../../../../packs/boards/*/mechanical.json", { eager: true, import: "default" });

function headerOf(json: unknown): PiHeader | null {
  if (typeof json !== "object" || json === null || !("header" in json)) return null;
  const h = (json as { header: { pitch?: unknown; pin1?: unknown; evenRow?: unknown } }).header;
  const pair = (v: unknown): readonly [number, number] | null => {
    if (!Array.isArray(v) || v.length !== 2) return null;
    const [a, b]: unknown[] = v;
    return typeof a === "number" && typeof b === "number" ? [a, b] : null;
  };
  const pin1 = pair(h.pin1);
  const even = pair(h.evenRow);
  return typeof h.pitch === "number" && pin1 && even ? { pitch: h.pitch, pin1, evenRow: even } : null;
}

export const PI_HEADERS: ReadonlyMap<string, PiHeader> = new Map(
  Object.entries(MECH).flatMap(([path, json]) => {
    const id = /boards\/([^/]+)\/mechanical\.json$/.exec(path)?.[1];
    const header = headerOf(json);
    return id && header ? [[id, header] as const] : [];
  }),
);
