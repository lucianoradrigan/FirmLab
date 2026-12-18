import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ProjectState } from "@/domain/integration";
import { ProjectDiagram } from "@/features/integration/ProjectDiagram";
import { useModuleText } from "@/features/integration/module-text";
import { AssemblyView } from "@/features/integration/views/AssemblyView";
import { getBoard } from "@/platform/board-registry";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import styles from "./Colegio.module.css";

/**
 * Etapa 24.3: «what you will build», drawn by the Projects engine from the project's parts: the
 * wiring diagram, or the assembly in 3D (which falls back to the diagram without WebGL).
 */
export function BuildViews({ state }: { readonly state: ProjectState }) {
  const { t } = useTranslation("colegio");
  const moduleText = useModuleText();
  const [view, setView] = useState<"diagram" | "assembly">("diagram");
  const [selected, setSelected] = useState<string | null>(null);
  const partLabel = (id: string) => {
    const part = state.parts?.find((p) => p.id === id);
    return part ? moduleText.name(part.module) : id;
  };
  return (
    <div className={styles.views}>
      <ChoiceGroup
        label={t("project.views")}
        value={view}
        onChange={(v) => setView(v === "assembly" ? "assembly" : "diagram")}
        choices={[
          { key: "diagram", label: t("project.diagram") },
          { key: "assembly", label: t("project.assembly") },
        ]}
      />
      {view === "diagram" ? (
        <ProjectDiagram bare state={state} boardOf={getBoard} partLabel={partLabel} selected={selected} />
      ) : (
        <AssemblyView state={state} boardOf={getBoard} partLabel={partLabel} selected={selected} onSelect={setSelected} />
      )}
    </div>
  );
}
