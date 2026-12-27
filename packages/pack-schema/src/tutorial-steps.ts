import * as z from "zod/mini";

// packs/courses/pcb-v12/kicad/tutorials/<id>/steps.json: what a visual KiCad tutorial shows at each
// numbered step of the handbook. The handbook's own text stays whole and one click away (the page
// shows it under «Why»); this file adds the short instruction, the picture, the state to open in
// KiCad and what the reader must see. Written by hand; build.py checks its states with KiCad and
// writes views/index.json (TutorialViewsSchema) with the pictures.

const words = (s: string) => s.trim().split(/\s+/).length;
/** The longest instruction a step may give, in either language. */
export const MAX_STEP_WORDS = 40;

const Line = z.string().check(z.minLength(3), z.maxLength(420));
export const TextSchema = z.strictObject({ en: Line, es: Line });
export type StepText = z.infer<typeof TextSchema>;
export const Short = TextSchema.check(
  z.refine((t) => words(t.en) <= MAX_STEP_WORDS && words(t.es) <= MAX_STEP_WORDS, `an instruction has at most ${MAX_STEP_WORDS} words`),
);

const NAME = z.string().check(z.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/));
/** x, y, width, height: pixels of a picture of KiCad's window, millimetres of a board or a sheet. */
const Box = z.tuple([z.number(), z.number(), z.number(), z.number()]);

/** Where a picture comes from. All but `drawing` are KiCad's own output. */
const PictureSchema = z.union([
  /** KiCad's window, taken by the tutorial's shots.py. */
  z.strictObject({ shot: NAME }),
  /** A state drawn by kicad-cli; `crop` keeps one part of it. */
  z.strictObject({ state: NAME, view: z.enum(["schematic", "front", "back", "in1", "in2", "f-in1", "notes", "3d"]), crop: z.optional(Box), sheet: z.optional(z.string()) }),
  /** A drawing of ours (drawings/<name>.svg), for a step that happens outside KiCad. */
  z.strictObject({ drawing: NAME }),
]);
export type StepPicture = z.infer<typeof PictureSchema>;

export const StepPictureSchema = z.strictObject({
  after: PictureSchema,
  before: z.optional(PictureSchema),
  alt: TextSchema,
  /** What to look at, numbered on the picture and written below it. */
  marks: z.array(z.strictObject({ at: Box, text: TextSchema })).check(z.minLength(1), z.maxLength(5)),
  /** The part shown on a phone, when the whole picture would be too small to read. */
  phone: z.optional(Box),
});

export const TutorialStepSchema = z.strictObject({
  do: Short,
  /** Menus and dialogs to open, in KiCad's English; the Spanish names come from kicad-ui.json. */
  path: z.optional(z.array(z.string()).check(z.minLength(1))),
  /** Keys to press, as KiCad writes them. */
  keys: z.optional(z.array(z.string()).check(z.minLength(1))),
  picture: StepPictureSchema,
  /** A second place to look, when the step has two. */
  also: z.optional(StepPictureSchema),
  see: TextSchema,
  mistake: TextSchema,
  /** The project as this step leaves it: a key of `states`. */
  state: NAME,
  /** What the viewer opens on. */
  look: z.optional(z.strictObject({ file: z.enum(["board", "schematic"]), net: z.optional(z.string()) })),
  /** A clip of KiCad doing it (shots.py records it; make tutorial-videos encodes it). */
  clip: z.optional(z.strictObject({ id: NAME, captions: z.array(z.strictObject({ at: z.number(), text: TextSchema })).check(z.minLength(1)) })),
});
export type TutorialStep = z.infer<typeof TutorialStepSchema>;

/** Connections of a board that is still being routed: missing, not wrong. */
const Unrouted = z.int().check(z.minimum(1));
const Findings = z.array(z.string().check(z.regex(/^[a-z_0-9]+$/)));
/** One project, with the findings KiCad must report in it: none when it must be clean. */
export const StateSchema = z.strictObject({ erc: z.optional(Findings), drc: z.optional(Findings), unrouted: z.optional(Unrouted), text: TextSchema });
export const TutorialStepsSchema = z
  .strictObject({
    $schema: z.optional(z.string()),
    /** The handbook unit it illustrates. */
    tutorial: z.string(),
    label: z.string(),
    states: z.record(NAME, StateSchema),
    /** By the step's key in the handbook's procedure: "s0-0" is the first step of the first list. */
    steps: z.record(z.string().check(z.regex(/^s\d+-\d+$/)), TutorialStepSchema),
  })
  .check(
    z.refine(
      (t) =>
        Object.values(t.steps).every((s) =>
          [s.state, ...[s.picture.after, s.picture.before, s.also?.after, s.also?.before].flatMap((p) => (p && "state" in p ? [p.state] : []))].every((n) => n in t.states),
        ),
      "a step names a state that is not in `states`",
    ),
  );
export type TutorialSteps = z.infer<typeof TutorialStepsSchema>;

const ImageSchema = z.strictObject({ src: z.string(), w: z.int(), h: z.int(), bytes: z.int().check(z.maximum(150 * 1024)) });
/** Marks as fractions of the picture: left, top, width, height. */
const Mark = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const Marks = z.array(Mark);
const ShownSchema = z.strictObject({ wide: ImageSchema, phone: z.optional(ImageSchema) });
export const ShownPairSchema = z.strictObject({
  after: ShownSchema,
  before: z.optional(ShownSchema),
  marks: Marks,
  /** Null: that mark is outside the phone's crop, only in the whole picture. */
  phoneMarks: z.optional(z.array(z.nullable(Mark))),
});
export type StepViews = z.infer<typeof ShownPairSchema>;
export const ViewStateSchema = z.strictObject({ zip: z.string(), bytes: z.int(), erc: z.optional(z.int()), drc: z.optional(z.int()), unrouted: z.optional(z.int()), board: z.boolean(), schematic: z.boolean() });
export const TutorialViewsSchema = z.strictObject({
  kicad: z.string(),
  states: z.record(NAME, ViewStateSchema),
  steps: z.record(z.string(), z.strictObject({ picture: ShownPairSchema, also: z.optional(ShownPairSchema) })),
});
export type TutorialViews = z.infer<typeof TutorialViewsSchema>;
