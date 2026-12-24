import type { GuidedStep } from "@/domain/guided";

/** Markup out, for the tutor's context: the step as plain text. */
const plain = (rich: string): string => rich.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** The step on screen, as PhD Radrigan reads it (Etapa 13.5): where the student is and what for. */
export function describeStep(lesson: string, step: GuidedStep, index: number, total: number, passed: boolean): string {
  const parts = [
    `${lesson}, step ${index + 1} of ${total}${passed ? " (done)" : ""}.`,
    step.goal ? `Goal: ${plain(step.goal)}` : "",
    `Do: ${plain(step.do)}`,
    step.expect ? `Expected: ${plain(step.expect)}` : "",
    step.check.kind === "serial"
      ? `Checked automatically from the serial monitor${step.check.timing ? ", with the real sensor times on" : ""}.`
      : step.check.kind === "state"
        ? "Checked automatically from the state of the simulation."
        : "Checked by the student.",
  ];
  return parts.filter(Boolean).join("\n");
}
