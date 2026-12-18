import type { ProjectState } from "../integration";
import { type Catalog, constant, partNames } from "../project-wiring";

// Etapa 26.4: the code lines that use a pin. A part or a net chosen in another view marks, in the
// code, the lines that name its pins: the pin map's constants (BME688_SDA, BME688_ADDR) and the
// pin itself when its name cannot be mistaken (GPIO8, PB9, D8, A0; never a bare number).

export interface CodeLine {
  /** The file (the student's program, or a generated file's path). */
  readonly file: string;
  /** From 1. */
  readonly line: number;
  readonly text: string;
}

/** The words that name these pins of a board in code: the pin map's constants and the pins. */
export function pinWords(p: ProjectState, cat: Catalog, board: string, pins: ReadonlySet<string>, onlyPart?: string): string[] {
  const b = cat.board(board);
  const parts = (p.parts ?? []).filter((x) => x.board === board);
  const names = partNames(parts);
  const words = new Set<string>();
  for (const part of parts) {
    const mod = cat.module(part.module);
    if (!mod || (onlyPart && part.id !== onlyPart)) continue;
    const base = constant(names.get(part.id) ?? part.module);
    let any = false;
    for (const s of mod.signals) {
      const pin = part.pins[s.name];
      // A part: all its signals; a net: the signals on its pins.
      if (!pin || (!onlyPart && !pins.has(pin))) continue;
      words.add(`${base}_${constant(s.name)}`);
      any = true;
    }
    if (any && mod.i2c) words.add(`${base}_ADDR`);
  }
  const pinsOf = onlyPart ? Object.values(parts.find((x) => x.id === onlyPart)?.pins ?? {}) : [...pins];
  for (const pin of pinsOf) {
    for (const w of [pin, b?.pinLabels[pin], b?.codeNames?.[pin]]) if (w && !/^\d+$/.test(w) && /^[A-Za-z]/.test(w)) words.add(w);
    if (/^\d+$/.test(pin)) words.add(`GPIO${pin}`);
  }
  return [...words].sort();
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The lines of these files that use any of the words (as whole words). */
export function linesUsing(files: Readonly<Record<string, string>>, words: readonly string[]): CodeLine[] {
  if (!words.length) return [];
  const re = new RegExp(`(?<![A-Za-z0-9_])(?:${words.map(escape).join("|")})(?![A-Za-z0-9_])`);
  const out: CodeLine[] = [];
  for (const [file, text] of Object.entries(files)) {
    text.split("\n").forEach((line, i) => {
      if (re.test(line)) out.push({ file, line: i + 1, text: line.trim() });
    });
  }
  return out;
}
