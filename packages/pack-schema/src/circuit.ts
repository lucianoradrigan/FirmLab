import * as z from "zod/mini";

// Línea P, P4: a circuit as data: the chips it uses (packs/circuits/parts.json, with the pins of
// their package) and what is on each pin. The page draws it, KiCad opens it and the parts list comes
// from it. A pin not named is left open on purpose, and the drawing marks it.

const Text = z.string().check(z.minLength(1));
const Bilingual = z.strictObject({ en: Text, es: Text });
const LibraryId = z.string().check(z.regex(/^[^:]+:[^:]+$/));

/** What two-terminal parts there are. Pin 1 is `a` (a diode's cathode, a cell's +). */
export const TWO_TERMINAL = ["R", "C", "L", "D", "TVS", "LED", "BT", "F", "TH", "SW", "COIL"] as const;
export type TwoTerminal = (typeof TWO_TERMINAL)[number];

export const CircuitChipSchema = z.strictObject({
  /** What is written beside it and in the parts list. */
  value: Text,
  kind: z.enum(["ic", "nmos", "pmos"]),
  prefix: z.string().check(z.regex(/^[A-Z]+$/)),
  /** KiCad's official symbol; null: KiCad 10 has none. */
  symbol: z.nullable(LibraryId),
  footprint: LibraryId,
  datasheet: z.strictObject({ title: Text, url: z.url() }),
  pins: z
    .array(
      z.strictObject({
        num: Text,
        name: Text,
        type: z.enum(["power_in", "power_out", "bidirectional", "input", "output", "tri_state", "passive"]),
        /** The side of the box it is drawn on; absent: the right. */
        side: z.optional(z.enum(["left", "top", "bottom"])),
      }),
    )
    .check(z.minLength(2), z.refine((pins) => new Set(pins.map((p) => p.num)).size === pins.length, "each pin number once")),
});
export type CircuitChip = z.infer<typeof CircuitChipSchema>;
export const CircuitChipsSchema = z.record(z.string(), CircuitChipSchema);

const Ref = z.string().check(z.regex(/^[A-Z]+\d+$/));
export const CircuitPartSchema = z.union([
  z.strictObject({
    ref: Ref,
    /** An id of parts.json, or `module:<id>`: a catalogue part as its bare chip. */
    chip: Text,
    /** Pin number, or name (every pin with that name), → net. */
    nets: z.record(z.string(), Text),
  }),
  z.strictObject({
    ref: Ref,
    kind: z.enum(TWO_TERMINAL),
    value: Text,
    a: Text,
    b: Text,
    footprint: z.optional(LibraryId),
  }),
]);
export type CircuitPart = z.infer<typeof CircuitPartSchema>;

export const CircuitSchema = z
  .strictObject({
    $schema: z.optional(z.string()),
    id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/)),
    title: Bilingual,
    /** Each supply net and its voltage (GND apart). */
    rails: z.record(z.string(), z.number()),
    groups: z
      .array(
        z.strictObject({
          id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/)),
          title: Bilingual,
          /** What it does, in a sentence, and where its values come from. */
          note: z.optional(Bilingual),
          source: z.optional(Text),
          parts: z.array(CircuitPartSchema).check(z.minLength(1)),
        }),
      )
      .check(z.minLength(1)),
  })
  .check(
    z.refine((c) => {
      const refs = c.groups.flatMap((g) => g.parts.map((p) => p.ref));
      return new Set(refs).size === refs.length;
    }, "each reference once"),
    z.refine((c) => new Set(c.groups.map((g) => g.id)).size === c.groups.length, "each group once"),
  );
export type CircuitPack = z.infer<typeof CircuitSchema>;
