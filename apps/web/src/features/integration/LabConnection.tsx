import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { newProject, type ProjectState } from "@/domain/integration";
import { partNames } from "@/domain/project-wiring";
import { useBoardList } from "@/platform/board-store";
import { Icon } from "@/ui/Icon";
import styles from "./Integration.module.css";
import { useModuleText } from "./module-text";
import { projectPath } from "./paths";
import { ProjectDiagram } from "./ProjectDiagram";
import { projectStore } from "./project-store";
import { BomView } from "./views/BomView";
import { SchematicView } from "./views/SchematicView";
import views from "./views/Views.module.css";

// Etapa 26.5: a lab's «Connection»: the same views as Projects (the diagram, the schematic and the
// parts list), from the same netlist, read-only; and «Open as a project», which copies the
// assembly to Projects to change it there.

type Tab = "diagram" | "schematic" | "bom";
const TABS: readonly Tab[] = ["diagram", "schematic", "bom"];

export function LabConnection(props: {
  /** The project's name when opened (the lab's title). */
  readonly name: string;
  readonly state: ProjectState;
  /** Instead of copying the assembly (a guide starts its own project). */
  readonly onOpen?: () => void;
  readonly openLabel?: string;
}) {
  const { t } = useTranslation("integration");
  const id = useId();
  const boards = useBoardList();
  const moduleText = useModuleText();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("diagram");
  const [selected, setSelected] = useState<string | null>(null);
  const [net, setNet] = useState<string | null>(null);
  const boardOf = (b: string) => boards.find((x) => x.id === b);
  const names = partNames(props.state.parts ?? []);
  const partLabel = (p: string) => {
    const part = props.state.parts?.find((x) => x.id === p);
    return part ? moduleText.name(part.module) : (names.get(p) ?? p);
  };
  const open = () => {
    if (props.onOpen) return props.onOpen();
    const project = newProject(props.name, props.state);
    projectStore.put(project);
    void navigate(projectPath(project.id));
  };
  return (
    <div className={styles.labConnection}>
      <div className={views.bar}>
        <div role="tablist" aria-label={t("lab.views")} className={views.tabs}>
          {TABS.map((which) => (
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
                const i = TABS.indexOf(which);
                const next = e.key === "ArrowRight" ? TABS[(i + 1) % TABS.length] : e.key === "ArrowLeft" ? TABS[(i - 1 + TABS.length) % TABS.length] : undefined;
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
        <button type="button" className={styles.primary} onClick={open}>
          <Icon name="arrow" size={16} /> {props.openLabel ?? t("lab.open")}
        </button>
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className={views.panel}>
        {tab === "diagram" ? (
          <ProjectDiagram bare state={props.state} boardOf={boardOf} partLabel={partLabel} selected={selected} net={net} onSelect={setSelected} />
        ) : tab === "schematic" ? (
          <SchematicView name={props.name} state={props.state} boardOf={boardOf} selected={selected} onSelect={setSelected} partLabel={partLabel} net={net} onNet={setNet} />
        ) : (
          <BomView state={props.state} boardOf={boardOf} selected={selected} onSelect={setSelected} />
        )}
      </div>
      <p className={styles.muted}>{t("lab.readOnly")}</p>
    </div>
  );
}
