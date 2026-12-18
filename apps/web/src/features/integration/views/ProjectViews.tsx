import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import type { ProjectState } from "@/domain/integration";
import { ProjectDiagram } from "../ProjectDiagram";
import { AssemblyView } from "./AssemblyView";
import { BomView } from "./BomView";
import { ProjectRun } from "./ProjectRun";
import { SchematicView } from "./SchematicView";
import styles from "./Views.module.css";

// Etapa 20.5/20.6: the project seen four ways, in tabs that share one selection: the block
// diagram, the schematic, the 3D assembly and the code. Choosing a part in one marks it in the
// others (and the code shows its board). The boards that run here run from above the tabs.

export type ViewTab = "diagram" | "schematic" | "assembly" | "code" | "bom";

export function ProjectViews(props: {
  readonly name: string;
  readonly state: ProjectState;
  readonly boards: readonly Board[];
  readonly boardOf: (id: string) => Board | undefined;
  readonly partLabel: (id: string) => string;
  /** The code tab: it needs the board of the selection. */
  readonly code: (focusBoard: string | undefined) => ReactNode;
  /** Etapa 26.3: the schematic's title block: when it last changed, and its revision. */
  readonly updated?: string;
  readonly revision?: number;
}) {
  const { t } = useTranslation("integration");
  const id = useId();
  const [tab, setTab] = useState<ViewTab>("schematic");
  const [selected, setSelected] = useState<string | null>(null);
  const parts = props.state.parts ?? [];
  const tabs: ViewTab[] = ["diagram", "schematic", "assembly", "code", "bom"];
  const focusBoard = parts.find((p) => p.id === selected)?.board;
  const panel = (which: ViewTab) => {
    switch (which) {
      case "diagram":
        return <ProjectDiagram bare state={props.state} boardOf={props.boardOf} partLabel={props.partLabel} selected={selected} onSelect={setSelected} />;
      case "schematic":
        return (
          <SchematicView
            name={props.name}
            state={props.state}
            boardOf={props.boardOf}
            selected={selected}
            onSelect={setSelected}
            partLabel={props.partLabel}
            {...(props.updated ? { updated: props.updated } : {})}
            {...(props.revision ? { revision: props.revision } : {})}
          />
        );
      case "assembly":
        return <AssemblyView state={props.state} boardOf={props.boardOf} partLabel={props.partLabel} selected={selected} onSelect={setSelected} />;
      case "code":
        return props.code(focusBoard);
      case "bom":
        return <BomView state={props.state} boardOf={props.boardOf} selected={selected} onSelect={setSelected} />;
    }
  };
  return (
    <section aria-labelledby={`${id}-title`} className={styles.section}>
      <div className={styles.head}>
        <h3 id={`${id}-title`}>{t("views.title")}</h3>
        <p>{t("views.hint")}</p>
      </div>
      <ProjectRun name={props.name} state={props.state} boards={props.boards} />
      <div className={styles.bar}>
        <div role="tablist" aria-label={t("views.title")} className={styles.tabs}>
          {tabs.map((which) => (
            <button
              key={which}
              type="button"
              role="tab"
              id={`${id}-${which}`}
              aria-selected={tab === which}
              aria-controls={`${id}-panel`}
              tabIndex={tab === which ? 0 : -1}
              onClick={() => setTab(which)}
              onKeyDown={(e) => {
                const i = tabs.indexOf(which);
                const next = e.key === "ArrowRight" ? tabs[(i + 1) % tabs.length] : e.key === "ArrowLeft" ? tabs[(i - 1 + tabs.length) % tabs.length] : undefined;
                if (next) {
                  setTab(next);
                  document.getElementById(`${id}-${next}`)?.focus();
                }
              }}
            >
              {t(`views.tab.${which}`)}
            </button>
          ))}
        </div>
        {parts.length ? (
          <label className={styles.pick}>
            <span>{t("views.selected")}</span>
            <select value={selected ?? ""} onChange={(e) => setSelected(e.target.value || null)}>
              <option value="">{t("views.none")}</option>
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {props.partLabel(p.id)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className={styles.panel}>
        {panel(tab)}
      </div>
    </section>
  );
}
