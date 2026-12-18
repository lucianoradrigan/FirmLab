import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ProjectState } from "@/domain/integration";
import { buildNetlist } from "@/domain/schematic/netlist";
import { ProjectDiagram } from "@/features/integration/ProjectDiagram";
import { useModuleText } from "@/features/integration/module-text";
import { AssemblyView } from "@/features/integration/views/AssemblyView";
import { SchematicView } from "@/features/integration/views/SchematicView";
import { getBoard } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import styles from "./Colegio.module.css";
import { protectionsOf } from "./protection";
import { SymbolGuide } from "./SymbolGuide";

type View = "diagram" | "assembly" | "schematic";

/**
 * Etapa 24.3: «what you will build», drawn by the Projects engine from the project's parts: the
 * wiring diagram, or the assembly in 3D (which falls back to the diagram without WebGL).
 * Etapa 26.6: what keeps each part safe, in plain words, and an optional «See the schematic» with
 * its symbols explained; the same netlist as everywhere.
 */
export function BuildViews({ state }: { readonly state: ProjectState }) {
  const { t } = useTranslation("colegio");
  const moduleText = useModuleText();
  const [view, setView] = useState<View>("diagram");
  const [selected, setSelected] = useState<string | null>(null);
  // A part's name; two of a kind are told apart by their id (the traffic light's red, yellow, green).
  const partLabel = (id: string) => {
    const part = state.parts?.find((p) => p.id === id);
    if (!part) return id;
    const twins = (state.parts ?? []).filter((p) => p.module === part.module).length > 1;
    const tag = part.id === "red" || part.id === "yellow" || part.id === "green" ? t(`bench.color.${part.id}`) : part.id;
    return twins ? `${moduleText.name(part.module)} (${tag})` : moduleText.name(part.module);
  };
  const netlist = useMemo(() => buildNetlist(state, catalog, { boardName: (b) => getBoard(b)?.display.short ?? b, partName: (m) => moduleText.name(m) }), [state, moduleText]);
  const safe = protectionsOf(netlist, state);
  return (
    <div className={styles.views}>
      <ChoiceGroup
        label={t("project.views")}
        value={view}
        onChange={(v) => setView(v === "assembly" ? "assembly" : v === "schematic" ? "schematic" : "diagram")}
        choices={[
          { key: "diagram", label: t("project.diagram") },
          { key: "assembly", label: t("project.assembly") },
          { key: "schematic", label: t("project.schematic") },
        ]}
      />
      {view === "diagram" ? (
        <ProjectDiagram bare state={state} boardOf={getBoard} partLabel={partLabel} selected={selected} />
      ) : view === "assembly" ? (
        <AssemblyView state={state} boardOf={getBoard} partLabel={partLabel} selected={selected} onSelect={setSelected} />
      ) : (
        <>
          <SchematicView name={t("project.schematic")} state={state} boardOf={getBoard} selected={selected} onSelect={setSelected} partLabel={partLabel} />
          <SymbolGuide />
        </>
      )}
      {safe.length ? (
        <div className={styles.safe}>
          <h3>{t("protect.title")}</h3>
          <ul>
            {safe.map((p) => (
              <li key={`${p.kind}-${p.part}`}>{t(`protect.${p.kind}`, { part: partLabel(p.part), value: p.value ?? "" })}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
