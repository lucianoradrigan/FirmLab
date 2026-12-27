import * as z from "zod/mini";

// The course handbooks as the guide reads them: packs/courses/<course>/theory/, written by
// packages/content-tools from the LaTeX sources (the source of truth). One index per course and one
// document per unit (a \section of the firmware handbook, a \section of a PCB chapter). The guide
// never receives raw LaTeX or HTML: maths stays TeX for KaTeX, everything else is this tree.

/** Where a media path points, relative to the course folder: its LaTeX sources or the generated figures. */
const MEDIA = /^(source|theory\/figures)\/[\w./-]+$/;
const HREF = /^(https?:\/\/|mailto:|media:(source|theory\/figures)\/)/;

export type Inline =
  | { readonly t: "text"; readonly v: string }
  | { readonly t: "b" | "i" | "u" | "sup" | "sub"; readonly c: readonly Inline[] }
  | { readonly t: "code"; readonly v: string }
  /** TeX, rendered by KaTeX. */
  | { readonly t: "math"; readonly v: string }
  | { readonly t: "br" }
  /** http(s), mailto, or `media:<path>` for a file of the course (a PDF of lab sheets). */
  | { readonly t: "link"; readonly href: string; readonly c: readonly Inline[] }
  /** A \ref: another place of the same course. */
  | { readonly t: "xref"; readonly unit: string; readonly anchor?: string; readonly c: readonly Inline[] }
  /** A footnote marker: the note is `notes[n - 1]` of the unit. */
  | { readonly t: "fn"; readonly n: number };

export interface Cell {
  readonly c: readonly Block[];
  readonly cs?: number;
  readonly rs?: number;
}

export type Block =
  /** A heading inside the unit: 1 under the unit title, then 2 and 3. */
  | { readonly t: "h"; readonly level: 1 | 2 | 3; readonly id?: string; readonly n?: string; readonly c: readonly Inline[] }
  | { readonly t: "p"; readonly c: readonly Inline[] }
  | { readonly t: "list"; readonly ordered: boolean; readonly start?: number; readonly items: readonly (readonly Block[])[] }
  | { readonly t: "code"; readonly lang?: string; readonly v: string }
  /** Display maths; `n` is its equation number ("3.2", "(4)–(5)" for several lines). */
  | { readonly t: "math"; readonly v: string; readonly id?: string; readonly n?: string }
  /**
   * A figure. `src` is a media path; without it the figure is not shipped: `excluded` (third-party
   * material left out of the repo, the caption cites it) or `tikz` (a drawing that failed to compile).
   */
  | {
      readonly t: "fig";
      readonly src?: string;
      readonly missing?: "excluded" | "tikz";
      readonly alt: string;
      readonly caption?: readonly Inline[];
      readonly id?: string;
      readonly n?: string;
    }
  | {
      readonly t: "table";
      readonly id?: string;
      readonly n?: string;
      readonly caption?: readonly Inline[];
      readonly head: readonly (readonly Cell[])[];
      readonly rows: readonly (readonly Cell[])[];
    }
  /** A boxed aside of the handbook (lab box, warning, engineering rule...): `kind` is its LaTeX environment. */
  | { readonly t: "box"; readonly kind: string; readonly title?: readonly Inline[]; readonly c: readonly Block[] }
  | { readonly t: "quote"; readonly c: readonly Block[] }
  | { readonly t: "defs"; readonly items: readonly { readonly term: readonly Inline[]; readonly c: readonly Block[] }[] }
  | { readonly t: "hr" };

const inlines = (): z.ZodMiniType<readonly Inline[]> => z.readonly(z.array(InlineSchema));
const blocks = (): z.ZodMiniType<readonly Block[]> => z.readonly(z.array(BlockSchema));
const optional = <T extends z.ZodMiniType>(s: T) => z.optional(s);

export const InlineSchema: z.ZodMiniType<Inline> = z.lazy(() =>
  z.union([
    z.strictObject({ t: z.literal("text"), v: z.string() }),
    z.strictObject({ t: z.enum(["b", "i", "u", "sup", "sub"]), c: inlines() }),
    z.strictObject({ t: z.enum(["code", "math"]), v: z.string() }),
    z.strictObject({ t: z.literal("br") }),
    z.strictObject({ t: z.literal("link"), href: z.string().check(z.regex(HREF)), c: inlines() }),
    z.strictObject({ t: z.literal("xref"), unit: z.string(), anchor: optional(z.string()), c: inlines() }),
    z.strictObject({ t: z.literal("fn"), n: z.int().check(z.positive()) }),
  ]),
);

const CellSchema: z.ZodMiniType<Cell> = z.lazy(() =>
  z.strictObject({ c: blocks(), cs: optional(z.number()), rs: optional(z.number()) }),
);
const rows = () => z.readonly(z.array(z.readonly(z.array(CellSchema))));

export const BlockSchema: z.ZodMiniType<Block> = z.lazy(() =>
  z.union([
    z.strictObject({
      t: z.literal("h"),
      level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      id: optional(z.string()),
      n: optional(z.string()),
      c: inlines(),
    }),
    z.strictObject({ t: z.literal("p"), c: inlines() }),
    z.strictObject({
      t: z.literal("list"),
      ordered: z.boolean(),
      start: optional(z.number()),
      items: z.readonly(z.array(blocks())),
    }),
    z.strictObject({ t: z.literal("code"), lang: optional(z.string()), v: z.string() }),
    z.strictObject({ t: z.literal("math"), v: z.string(), id: optional(z.string()), n: optional(z.string()) }),
    z.strictObject({
      t: z.literal("fig"),
      src: optional(z.string().check(z.regex(MEDIA))),
      missing: optional(z.enum(["excluded", "tikz"])),
      alt: z.string(),
      caption: optional(inlines()),
      id: optional(z.string()),
      n: optional(z.string()),
    }),
    z.strictObject({
      t: z.literal("table"),
      id: optional(z.string()),
      n: optional(z.string()),
      caption: optional(inlines()),
      head: rows(),
      rows: rows(),
    }),
    z.strictObject({ t: z.literal("box"), kind: z.string(), title: optional(inlines()), c: blocks() }),
    z.strictObject({ t: z.literal("quote"), c: blocks() }),
    z.strictObject({
      t: z.literal("defs"),
      items: z.readonly(z.array(z.strictObject({ term: inlines(), c: blocks() }))),
    }),
    z.strictObject({ t: z.literal("hr") }),
  ]),
);

const ID = z.string().check(z.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/));

/** packs/courses/<course>/theory/units/<id>.json */
export const UnitSchema = z.strictObject({
  course: ID,
  id: ID,
  group: ID,
  title: z.string(),
  n: optional(z.string()),
  words: z.number(),
  blocks: blocks(),
  notes: z.readonly(z.array(blocks())),
});
export type Unit = z.infer<typeof UnitSchema>;

export const UnitEntrySchema = z.strictObject({
  id: ID,
  title: z.string(),
  n: optional(z.string()),
  words: z.number(),
  /** Its headings, for the contents and for checking that every LaTeX section arrived. */
  headings: z.number(),
});

/** packs/courses/<course>/theory/index.json */
export const CourseIndexSchema = z.strictObject({
  id: ID,
  title: z.string(),
  subtitle: z.string(),
  edition: z.string(),
  language: z.string(),
  groups: z.readonly(
    z.array(
      z.strictObject({
        id: ID,
        title: z.string(),
        n: optional(z.string()),
        units: z.readonly(z.array(UnitEntrySchema)),
      }),
    ),
  ),
  /** What the conversion produced, checked by the tests against the LaTeX. */
  stats: z.strictObject({
    sectioning: z.number(),
    figures: z.number(),
    tikz: z.number(),
    excluded: z.number(),
    equations: z.number(),
    tables: z.number(),
    code: z.number(),
  }),
});
export type CourseIndex = z.infer<typeof CourseIndexSchema>;
export type UnitEntry = z.infer<typeof UnitEntrySchema>;

const texts = () => z.record(z.string(), z.string().check(z.minLength(1)));

/**
 * packs/courses/<course>/translations/es/<unit>.json, written by hand: each text of the unit as it
 * is in the handbook (with the light marks of content-tools' translate.ts) and its Spanish.
 * `reviewed` is true only once the author has read it.
 */
export const UnitTranslationSchema = z.strictObject({
  $schema: optional(z.string()),
  unit: ID,
  reviewed: z.boolean(),
  title: z.strictObject({ en: z.string(), es: z.string() }),
  texts: texts(),
});
export type UnitTranslation = z.infer<typeof UnitTranslationSchema>;

/** packs/courses/<course>/translations/es/_course.json: the course's own titles; `groups` by English title. */
export const CourseTranslationSchema = z.strictObject({
  $schema: optional(z.string()),
  title: z.string(),
  subtitle: z.string(),
  groups: texts(),
});
export type CourseTranslation = z.infer<typeof CourseTranslationSchema>;

/** packs/courses/<course>/theory/es/units/<id>.json, generated: the unit with its Spanish in place. */
export const TranslatedUnitSchema = z.strictObject({
  language: z.literal("es"),
  reviewed: z.boolean(),
  /** Texts still in English, because the handbook changed after they were translated. */
  pending: z.number(),
  unit: UnitSchema,
});
export type TranslatedUnit = z.infer<typeof TranslatedUnitSchema>;

/** packs/courses/<course>/theory/es/titles.json, generated: Spanish titles by group id and unit id. */
export const CourseTitlesSchema = z.strictObject({
  language: z.literal("es"),
  title: z.string(),
  subtitle: z.string(),
  groups: z.record(ID, z.string()),
  units: z.record(ID, z.string()),
});
export type CourseTitles = z.infer<typeof CourseTitlesSchema>;

/**
 * packs/courses/map.json: what each unit of theory is practised with. Written by hand; the guide's
 * tests check every unit, lesson, board and part it names.
 */
export const TheoryMapSchema = z.strictObject({
  $schema: optional(z.string()),
  links: z.readonly(
    z.array(
      z.strictObject({
        course: ID,
        unit: ID,
        lessons: optional(z.readonly(z.array(z.string()))),
        boards: optional(z.readonly(z.array(ID))),
        parts: optional(z.readonly(z.array(z.string()))),
      }),
    ),
  ),
});
export type TheoryMap = z.infer<typeof TheoryMapSchema>;
