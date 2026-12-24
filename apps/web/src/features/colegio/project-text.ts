import { useTranslation } from "react-i18next";
import { placeOf } from "@/content/colegio/ids";

// Etapa 24.3: a Colegio project's texts (locales/<l>/colegio.json, projects.<id>). Every project
// has the same keys; the content test checks it.
export interface ProjectText {
  readonly title: string;
  readonly goal: string;
  readonly build: readonly string[];
  readonly safety: readonly string[];
  readonly guided: readonly string[];
  readonly learned: readonly string[];
  readonly challenge: string;
}

/** «Proyecto 4 de 10», or «Proyecto extra 2 de 4». */
export function useProjectNumber(): (id: string) => string {
  const { t } = useTranslation("colegio");
  return (id) => {
    const { extra, n, total } = placeOf(id);
    return t(extra ? "project.numberExtra" : "project.number", { n, total });
  };
}

export function useProjectText(): (id: string) => ProjectText {
  const { t } = useTranslation("colegio");
  return (id) => {
    const value = t(`projects.${id}` as "projects.COL-01", { returnObjects: true }) as unknown;
    const v = (value && typeof value === "object" ? value : {}) as Partial<ProjectText>;
    return {
      title: v.title ?? id,
      goal: v.goal ?? "",
      build: v.build ?? [],
      safety: v.safety ?? [],
      guided: v.guided ?? [],
      learned: v.learned ?? [],
      challenge: v.challenge ?? "",
    };
  };
}
