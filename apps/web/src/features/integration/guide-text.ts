import { useTranslation } from "react-i18next";

/** The text of a guided lab, whose keys are built from data (guides.<id>.…), as plain strings. */
export function useGuideText() {
  const { t } = useTranslation("integration");
  const plain = t as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
  return {
    title: (id: string) => plain(`guides.${id}.title`),
    summary: (id: string) => plain(`guides.${id}.summary`),
    step: (id: string, step: number, field: "title" | "text" | "check") => plain(`guides.${id}.steps.${step + 1}.${field}`),
  };
}
