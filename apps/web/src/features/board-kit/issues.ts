import type { KitIssue, KitStep } from "@embedded-ia/pack-schema/kit";
import type { TFunction } from "i18next";

export const STEPS = ["basics", "pins", "onboard", "visuals", "documents", "firmware", "review"] as const;
export type WizardStep = (typeof STEPS)[number];

/** The issues of one step, and the one for a field (the first), if any. */
export function issuesOf(issues: readonly KitIssue[], step: KitStep) {
  const own = issues.filter((i) => i.step === step);
  return { own, at: (field: string) => own.find((i) => i.field === field) };
}

/** An issue in the reader's language: the code's message, or the English one for a new code. */
export function issueText(
  t: TFunction<"kit">,
  issue: { readonly code: string; readonly message: string; readonly field: string; readonly line?: number; readonly params?: Readonly<Record<string, unknown>> },
): string {
  const key = `issues.${issue.code}`;
  const values = { field: issue.field, line: issue.line ?? "", ...issue.params };
  // dynamic key: codes come from pack-schema and the API; an unknown one falls back to English.
  return t(key as "issues.schema", { ...values, defaultValue: issue.message });
}
