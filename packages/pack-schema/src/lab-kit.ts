import * as z from "zod/mini";

// Línea P, P6: a lab's kit (packs/lab-kits/<ID>.json): questions before starting, data to analyse
// (data/<ID>.csv), a program with one hidden fault and what it does (evidence/<ID>.txt), the rubric and
// what the teacher needs. Every text in both languages; `review` says no teacher has read it yet.
const Text = z.strictObject({ en: z.string().check(z.minLength(1)), es: z.string().check(z.minLength(1)) });

export const LabKitSchema = z.strictObject({
  $schema: z.optional(z.string()),
  id: z.string().check(z.regex(/^[A-Z]{3}-\d{2}$/)),
  review: z.enum(["pending", "done"]),
  questions: z.array(z.strictObject({ ask: Text, answer: Text })).check(z.length(3)),
  /** Only for the labs whose connection section has no list of parts of its own. */
  materials: z.array(Text),
  data: z.strictObject({
    /** Where the numbers come from: simulated, calculated or illustrative; never measured. */
    how: Text,
    columns: z.array(z.strictObject({ id: z.string(), label: Text, unit: z.string() })).check(z.minLength(2)),
    /** The columns of the chart: one x and quantities of a single unit. No y: only the table. */
    x: z.string(),
    y: z.array(z.string()).check(z.maxLength(4)),
    limits: z.optional(z.array(z.strictObject({ value: z.number(), label: Text }))),
    ask: Text,
    answer: Text,
  }),
  fault: z.strictObject({
    /** The file of the repository, and the only change that makes its faulty version. */
    file: z.string(),
    find: z.string(),
    change: z.string(),
    symptom: Text,
    clues: z.array(Text).check(z.length(3)),
    cause: Text,
    fix: Text,
  }),
  /** The lab's own two criteria; diagnosis and report are the same in all. */
  rubric: z.array(z.strictObject({ name: Text, full: Text, partial: Text })).check(z.length(2)),
  teacher: z.strictObject({
    /** Least and most time in class. */
    minutes: z.tuple([z.number(), z.number()]),
    mistakes: z.array(Text).check(z.minLength(2)),
  }),
});
export type LabKit = z.infer<typeof LabKitSchema>;
export type KitText = z.infer<typeof Text>;
