// Línea P, P7.1: an I²C chip of the student's own, written as a table of registers in JSON: no code.
// The table is read here (its size, its shape and whether it makes sense), and turned into plain numbers
// (`chipOptions`), which is all that reaches an engine (own-chip.ts): a text of the student never runs, nor
// travels, anywhere. A register is one or two bytes; it holds a number, or follows one of the page's sliders by
// value = register × lsb + offset. What a table cannot say: a conversion's time, a CRC, a page of memory.
import * as z from "zod/mini";
import { CHIP_FLAGS, CHIP_MAX_INPUTS, CHIP_MAX_REGISTERS } from "./own-chip.ts";

export const CHIP_FORMAT = "firmlab-chip";
export const CHIP_VERSION = 1;
export const CHIP_EXTENSION = ".chip.json";
/** The largest table that is read, before looking inside it. */
export const CHIP_MAX_CHARS = 16_000;

const Finite = z.number().check(z.gte(-1e9), z.lte(1e9));
/** One line that can go into a comment of the program: no control characters and no backslash. */
const Line = (max: number) => z.string().check(z.minLength(1), z.maxLength(max), z.regex(/^[^\p{Cc}\p{Zl}\p{Zp}\\]*$/u));
const Hex = (digits: number) => z.string().check(z.regex(new RegExp(`^0x[0-9A-Fa-f]{1,${digits}}$`)));

const Register = z.strictObject({
  address: Hex(2),
  /** As in the program: the constant's name. */
  name: z.string().check(z.regex(/^[A-Z][A-Z0-9_]{0,23}$/)),
  about: z.optional(Line(160)),
  bytes: z.optional(z.union([z.literal(1), z.literal(2)])),
  /** Which byte comes first; "msb" unless it is said. */
  order: z.optional(z.enum(["msb", "lsb"])),
  access: z.optional(z.enum(["r", "rw"])),
  /** What it holds when it receives power. */
  reset: z.optional(Hex(4)),
  /** The bits a program can change; all of them unless it is said. */
  mask: z.optional(Hex(4)),
  /** The slider it follows. */
  input: z.optional(z.string()),
  lsb: z.optional(Finite),
  offset: z.optional(Finite),
  signed: z.optional(z.boolean()),
});
const Input = z.strictObject({
  id: z.string().check(z.regex(/^[a-z][a-z0-9_]{0,15}$/)),
  name: Line(40),
  unit: z.optional(z.string().check(z.maxLength(8), z.regex(/^[^\p{Cc}\\]*$/u))),
  min: Finite,
  max: Finite,
  step: z.optional(z.number().check(z.gt(0), z.lte(1e9))),
  start: Finite,
});
export const ChipTable = z.strictObject({
  format: z.literal(CHIP_FORMAT),
  version: z.literal(CHIP_VERSION),
  name: Line(60),
  /** Seven bits, as in the program: 0x08 to 0x77. */
  address: Hex(2),
  registers: z.array(Register).check(z.minLength(1), z.maxLength(CHIP_MAX_REGISTERS)),
  inputs: z.optional(z.array(Input).check(z.maxLength(CHIP_MAX_INPUTS))),
});
export type ChipTable = z.infer<typeof ChipTable>;
export type ChipRegister = ChipTable["registers"][number];

export type ChipProblem =
  | { readonly code: "tooLong" | "notJson" | "newerVersion" }
  /** Something missing, left over or not of its kind: where it is. */
  | { readonly code: "shape"; readonly at: string }
  | { readonly code: "address"; readonly at: string }
  | { readonly code: "overlap" | "sameName" | "past" | "tooBig" | "noInput" | "lsb" | "range"; readonly at: string }
  | { readonly code: "inputRange" | "sameInput"; readonly at: string };
export type ChipResult = { readonly ok: true; readonly table: ChipTable } | { readonly ok: false; readonly problems: readonly ChipProblem[] };

export const bytesOf = (r: ChipRegister): 1 | 2 => r.bytes ?? 1;
const full = (r: ChipRegister): number => (bytesOf(r) === 2 ? 0xffff : 0xff);

/** What a register holds for a value of its slider, without cutting it. */
const rawOf = (r: ChipRegister, value: number): number => Math.round((value - (r.offset ?? 0)) / (r.lsb ?? 1));
const fits = (r: ChipRegister, raw: number): boolean => (r.signed ? raw >= -(full(r) + 1) / 2 && raw <= (full(r) - 1) / 2 : raw >= 0 && raw <= full(r));

/** Reads a table: never throws and never guesses; it says everything it found wrong. */
export function readChip(text: string): ChipResult {
  const no = (...problems: ChipProblem[]): ChipResult => ({ ok: false, problems });
  if (text.length > CHIP_MAX_CHARS) return no({ code: "tooLong" });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return no({ code: "notJson" });
  }
  if (typeof raw === "object" && raw !== null && "version" in raw && typeof raw.version === "number" && raw.version > CHIP_VERSION) return no({ code: "newerVersion" });
  const parsed = ChipTable.safeParse(raw);
  if (!parsed.success) {
    const at = parsed.error.issues.map((i) => [...i.path, ...(i.code === "unrecognized_keys" ? [i.keys[0] ?? ""] : [])].join(" › "));
    return no(...[...new Set(at)].slice(0, 8).map((x): ChipProblem => ({ code: "shape", at: x })));
  }
  const table = parsed.data;
  const problems: ChipProblem[] = [];
  const address = Number(table.address);
  if (address < 0x08 || address > 0x77) problems.push({ code: "address", at: table.address });
  const inputs = new Map((table.inputs ?? []).map((i) => [i.id, i]));
  if (inputs.size !== (table.inputs ?? []).length) problems.push({ code: "sameInput", at: "inputs" });
  for (const i of inputs.values()) if (!(i.min < i.max) || i.start < i.min || i.start > i.max) problems.push({ code: "inputRange", at: i.id });
  const taken = new Map<number, string>();
  const names = new Set<string>();
  for (const r of table.registers) {
    if (names.has(r.name)) problems.push({ code: "sameName", at: r.name });
    names.add(r.name);
    const first = Number(r.address);
    if (first + bytesOf(r) > 256) problems.push({ code: "past", at: r.name });
    for (let b = first; b < first + bytesOf(r); b++) {
      if (taken.has(b)) problems.push({ code: "overlap", at: `${taken.get(b)}, ${r.name}` });
      taken.set(b, r.name);
    }
    if (Number(r.reset ?? 0) > full(r) || Number(r.mask ?? 0) > full(r)) problems.push({ code: "tooBig", at: r.name });
    if (r.lsb === 0) problems.push({ code: "lsb", at: r.name });
    else if (r.input !== undefined) {
      const i = inputs.get(r.input);
      if (!i) problems.push({ code: "noInput", at: r.name });
      else if (!fits(r, rawOf(r, i.min)) || !fits(r, rawOf(r, i.max))) problems.push({ code: "range", at: r.name });
    }
  }
  return problems.length ? { ok: false, problems } : { ok: true, table };
}

export const chipFile = (table: ChipTable): string => `${JSON.stringify(table, null, 2)}\n`;

/** The table as numbers, for an engine's `device` message: `in0`, `in1`… are its sliders, in order. */
export function chipOptions(table: ChipTable): Record<string, number> {
  const inputs = table.inputs ?? [];
  const out: Record<string, number> = { address: Number(table.address), registers: table.registers.length };
  inputs.forEach((i, n) => (out[`in${n}`] = i.start));
  table.registers.forEach((r, n) => {
    const set = (key: string, value: number) => (out[`r${n}${key}`] = value);
    set("a", Number(r.address));
    set("b", bytesOf(r));
    set("f", (r.access === "rw" ? CHIP_FLAGS.writes : 0) | (r.order === "lsb" ? CHIP_FLAGS.lowFirst : 0) | (r.signed ? CHIP_FLAGS.signed : 0));
    set("v", Number(r.reset ?? 0));
    set("m", r.mask === undefined ? full(r) : Number(r.mask));
    const input = inputs.findIndex((i) => i.id === r.input);
    if (input < 0) return;
    set("i", input);
    set("l", r.lsb ?? 1);
    set("o", r.offset ?? 0);
  });
  return out;
}
