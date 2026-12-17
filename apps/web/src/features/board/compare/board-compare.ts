// The board comparison (#/boards/compare?ids=a,b): the same facts for every board picked, row by
// row, which rows differ, and those differences grouped for the summary at the top. Pure: the page
// formats the values (numbers in the reader's locale, interface words through i18next).
import { type Board, classifyPin, runsLinux } from "@/domain/board";
import { supportLevel } from "@/domain/board-support";

/** What the comparison reads of a chip's content (packs/mcus/<mcu>/chip.json, in the language on screen). */
export interface ChipFacts {
  readonly name: string;
  readonly headline: readonly { readonly value: number; readonly unit: string; readonly label: string }[];
  readonly power: readonly { readonly name: string; readonly currentMa?: { readonly typ: number } }[];
}

export interface CompareInput {
  readonly board: Board;
  /** Absent when the board's microcontroller has no chip content. */
  readonly chip?: ChipFacts;
  /** The sensors soldered on the board, by name. */
  readonly sensors: readonly string[];
}

export type Value =
  | { readonly kind: "none" }
  /** A proper name or a figure the pack writes as text: shown as is. */
  | { readonly kind: "text"; readonly text: string }
  /** An interface word: the page translates `compare.values.<key>`. */
  | { readonly kind: "word"; readonly key: string }
  | { readonly kind: "num"; readonly n: number; readonly unit?: string }
  | { readonly kind: "size"; readonly w: number; readonly h: number }
  | { readonly kind: "list"; readonly items: readonly string[] }
  | { readonly kind: "mode"; readonly name: string; readonly ma: number };

export const ROW_GROUPS = ["general", "io", "chip", "power", "onboard", "software"] as const;
export type RowGroup = (typeof ROW_GROUPS)[number];

export interface Row {
  /** The row's interface label: `compare.rows.<key>`. */
  readonly key: string;
  readonly group: RowGroup;
  /** One value per board, in the order the boards were given. */
  readonly values: readonly Value[];
  readonly differs: boolean;
}

const none: Value = { kind: "none" };

/** Two values are the same fact when they print the same; a list's order does not matter. */
export function sameValue(a: Value, b: Value): boolean {
  const norm = (v: Value) => (v.kind === "list" ? JSON.stringify([...v.items].sort()) : JSON.stringify(v));
  return norm(a) === norm(b);
}

const measured = (chip?: ChipFacts) =>
  (chip?.power ?? []).flatMap((m) => (m.currentMa ? [{ name: m.name, ma: m.currentMa.typ }] : []));

function modeValue(chip: ChipFacts | undefined, pick: "high" | "low"): Value {
  const modes = measured(chip);
  if (!modes.length) return none;
  const m = modes.reduce((a, b) => (pick === "high" ? (b.ma > a.ma ? b : a) : b.ma < a.ma ? b : a));
  return { kind: "mode", name: m.name, ma: m.ma };
}

const headerPins = (board: Board) => board.headers.reduce((n, h) => n + h.pins.length, 0);
const freePins = (board: Board) => {
  const pins = new Set(board.headers.flatMap((h) => h.pins));
  return [...pins].filter((p) => classifyPin(board, p) === "safe").length;
};

type Getter = (input: CompareInput) => Value;

const ROWS: readonly (readonly [string, RowGroup, Getter])[] = [
  ["vendor", "general", ({ board }) => ({ kind: "text", text: board.vendor })],
  ["variant", "general", ({ board }) => ({ kind: "text", text: board.display.variant })],
  ["runs", "general", ({ board }) => ({ kind: "word", key: runsLinux(board) ? "linux" : "firmware" })],
  ["type", "general", ({ board }) => ({ kind: "word", key: board.type === "custom" ? "custom" : "devboard" })],
  ["size", "general", ({ board }) => (board.dimensions ? { kind: "size", w: board.dimensions.width, h: board.dimensions.height } : none)],
  ["logic", "io", ({ board }) => (board.logicVolts ? { kind: "num", n: board.logicVolts, unit: "V" } : none)],
  ["headerPins", "io", ({ board }) => ({ kind: "num", n: headerPins(board) })],
  ["freePins", "io", ({ board }) => ({ kind: "num", n: freePins(board) })],
  ["chip", "chip", ({ board, chip }) => ({ kind: "text", text: chip?.name ?? board.mcu })],
  [
    "headline",
    "chip",
    ({ chip }) =>
      chip?.headline.length ? { kind: "list", items: chip.headline.map((h) => `${h.value} ${h.unit} · ${h.label}`) } : none,
  ],
  ["powerHigh", "power", ({ chip }) => modeValue(chip, "high")],
  ["powerLow", "power", ({ chip }) => modeValue(chip, "low")],
  ["powerModes", "power", ({ chip }) => (chip ? { kind: "num", n: measured(chip).length } : none)],
  ["sensors", "onboard", ({ sensors }) => (sensors.length ? { kind: "list", items: sensors } : { kind: "word", key: "noSensors" })],
  ["toolchains", "software", ({ board }) => ({ kind: "list", items: board.toolchains })],
  ["support", "software", ({ board }) => ({ kind: "word", key: `level.${supportLevel(board)}` })],
  [
    "emulator",
    "software",
    ({ board }) => (board.simulation.emulator ? { kind: "text", text: board.simulation.emulator.engine } : { kind: "word", key: "noEmulator" }),
  ],
  ["tracks", "software", ({ board }) => ({ kind: "num", n: board.tracks.length })],
  ["datasheets", "software", ({ board }) => ({ kind: "num", n: board.datasheets.length })],
];

/** Every row for the boards given, in their order; `differs` when any two boards disagree. */
export function compareRows(inputs: readonly CompareInput[]): Row[] {
  return ROWS.map(([key, group, get]) => {
    const values = inputs.map(get);
    const differs = values.some((v) => !sameValue(v, values[0] ?? none));
    return { key, group, values, differs };
  });
}

/**
 * The summary: for each row that differs (the chip's headline numbers excepted: they are a list per
 * chip, read in the table), the boards grouped by the value they share, in first-seen order.
 */
export function differences(rows: readonly Row[]): { key: string; groups: { value: Value; boards: number[] }[] }[] {
  return rows
    .filter((r) => r.differs && r.key !== "headline")
    .map((r) => {
      const groups: { value: Value; boards: number[] }[] = [];
      r.values.forEach((value, i) => {
        const g = groups.find((x) => sameValue(x.value, value));
        if (g) g.boards.push(i);
        else groups.push({ value, boards: [i] });
      });
      return { key: r.key, groups };
    });
}

/** At most this many boards side by side: a fifth column no longer fits a laptop screen. */
export const COMPARE_MAX = 4;

/** The comparison page's address for these boards (the gallery opens it in a new window). */
export const compareHref = (ids: readonly string[]) => `/boards/compare?ids=${ids.map(encodeURIComponent).join(",")}`;

/** The ids in ?ids=a,b,c: known boards only, each once, at most `max`. */
export function parseIds(param: string | null, known: (id: string) => boolean, max = COMPARE_MAX): string[] {
  const ids = (param ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return [...new Set(ids)].filter(known).slice(0, max);
}
