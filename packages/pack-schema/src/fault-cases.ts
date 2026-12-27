import * as z from "zod/mini";
import { ShownPairSchema, StateSchema, StepPictureSchema, TextSchema, Short, ViewStateSchema } from "./tutorial-steps.ts";

// packs/courses/pcb-v12/kicad/tutorials/find-the-fault/cases.json: the handbook's fifteen failure modes
// and eight diagnosis cases, each as two KiCad projects: one with the fault, one without it. The reader
// looks at the first, chooses what is wrong and then sees the second. Most faults pass ERC and DRC.

const Picture = StepPictureSchema.check(z.refine((p) => !p.before, "a case has a wrong and a right picture, not a before"));

export const FaultCaseSchema = z.strictObject({
  /** The handbook unit that explains it. */
  unit: z.string(),
  title: TextSchema,
  /** What the reader is told, and what to look for. */
  ask: Short,
  options: z.array(TextSchema).check(z.length(3)),
  answer: z.int().check(z.minimum(0), z.maximum(2)),
  /** After a wrong answer: where to look. */
  hint: TextSchema,
  wrong: Picture,
  right: Picture,
  why: TextSchema,
  /** How to find it on one's own board. */
  check: TextSchema,
});
export type FaultCase = z.infer<typeof FaultCaseSchema>;

const Key = z.string().check(z.regex(/^(m(0[1-9]|1[0-5])|c0[1-8])$/));
export const FaultCasesSchema = z.strictObject({ $schema: z.optional(z.string()), states: z.record(z.string(), StateSchema), cases: z.record(Key, FaultCaseSchema) }).check(
  z.refine(
    (f) =>
      Object.entries(f.cases).every(([key, c]) =>
        (["wrong", "right"] as const).every((side) => {
          const { after } = c[side];
          return "state" in after && after.state === `${key}-${side}` && after.state in f.states;
        }),
      ),
    "a case shows its own two states",
  ),
  z.refine((f) => Object.entries(f.states).every(([name, s]) => name.endsWith("-wrong") || (!s.erc?.length && !s.drc?.length)), "a corrected board has no findings"),
);
export type FaultCases = z.infer<typeof FaultCasesSchema>;

export const FaultViewsSchema = z.strictObject({
  kicad: z.string(),
  states: z.record(z.string(), ViewStateSchema),
  cases: z.record(Key, z.strictObject({ wrong: ShownPairSchema, right: ShownPairSchema })),
});
export type FaultViews = z.infer<typeof FaultViewsSchema>;
