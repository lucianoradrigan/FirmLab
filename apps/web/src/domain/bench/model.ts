import * as z from "zod/mini";

// Etapa 28B.1: the bench, stored with the project. What is physically where: the breadboard, each
// part (plugged by the hole of its first pin, or loose on the table), the resistors the student
// places, and each wire with its two ends and its colour. The connections every view draws are still
// the parts' pins (Etapa 26.1): when the student edits the bench, the pins are worked out again from
// it (domain/bench/connect.ts, benchPins); when they connect by buses, the bench places what changed
// (domain/bench/layout.ts, syncBench). One truth, two ways to edit it.

export const BREADBOARDS = ["protoboard-830", "protoboard-400"] as const;
export type BreadboardId = (typeof BREADBOARDS)[number];

export const WIRE_COLORS = ["red", "black", "yellow", "green", "blue", "orange", "purple", "white"] as const;
export type WireColor = (typeof WIRE_COLORS)[number];

/** Where an item sits: the hole of its first pin, or a spot on the table (mm, the bench's frame). */
const At = z.union([z.object({ hole: z.string() }), z.object({ table: z.tuple([z.number(), z.number()]) })]);
/** A wire's end: a breadboard hole, a board header pin (`<header>:<position>`) or a loose item's pin. */
const End = z.union([z.object({ hole: z.string() }), z.object({ board: z.string() }), z.object({ item: z.string(), pin: z.string() })]);

const Item = z.object({
  id: z.string(),
  /** A project part (`part`: its id in `parts`) or a resistor only the bench has (`ohms`). */
  part: z.optional(z.string()),
  ohms: z.optional(z.number().check(z.minimum(1), z.maximum(10_000_000))),
  at: At,
  /** Quarter turns about the vertical axis (0–3). */
  rot: z.number().check(z.int(), z.minimum(0), z.maximum(3)),
});
const BenchWire = z.object({ id: z.string(), a: End, b: End, color: z.enum(WIRE_COLORS) });

export const BenchSchema = z.object({
  breadboard: z.enum(BREADBOARDS),
  items: z.array(Item),
  wires: z.array(BenchWire),
});

export type Bench = z.infer<typeof BenchSchema>;
export type BenchItem = z.infer<typeof Item>;
export type BenchWire = z.infer<typeof BenchWire>;
export type BenchEnd = z.infer<typeof End>;
export type BenchAt = z.infer<typeof At>;

export const endKey = (e: BenchEnd): string => ("hole" in e ? `h:${e.hole}` : "board" in e ? `b:${e.board}` : `p:${e.item}:${e.pin}`);
