import { type ReactNode, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import { pinWords } from "@/domain/connections/code-lines";
import type { ProjectState } from "@/domain/integration";
import { buildNetlist } from "@/domain/schematic/netlist";
import { kitPinNote } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import { ProjectDiagram } from "../ProjectDiagram";
import { BenchReference } from "@/features/bench/BenchReference";
import benchStyles from "@/features/bench/Bench.module.css";
import { AssemblyView } from "./AssemblyView";
import { BomView } from "./BomView";
import { PartPanel } from "./PartPanel";
import { useBenchLive } from "./use-bench-live";
import { ProjectRun } from "./ProjectRun";
import { SchematicView } from "./SchematicView";
import styles from "./Views.module.css";

// Etapa 20.5/20.6: the project seen four ways, in tabs that share one selection: the block
// diagram, the schematic, the 3D assembly and the code. Choosing a part in one marks it in the
// others (and the code shows its board). The boards that run here run from above the tabs.

export type ViewTab = "diagram" | "schematic" | "assembly" | "code" | "bom";

export interface CodeFocus {
  readonly board?: string | undefined;
  readonly words: readonly string[];
  /** The part's name or the net's, for the heading of the lines. */
  readonly what?: string | undefined;
}

export function ProjectViews(props: {
  readonly name: string;
  readonly state: ProjectState;
  readonly boards: readonly Board[];
  readonly boardOf: (id: string) => Board | undefined;
  readonly partLabel: (id: string) => string;
  /**
   * The code tab: the board of the selection and, Etapa 26.4, the words that name its pins in code
   * (the lines that use them are marked) and what was chosen.
   */
  readonly code: (focus: CodeFocus) => ReactNode;
  /** Etapa 26.4: where the student moved the blocks of a view (absent: the views are read-only). */
  readonly onLayout?: (layout: NonNullable<ProjectState["layout"]>) => void;
  /** Etapa 26.3: the schematic's title block: when it last changed, and its revision. */
  readonly updated?: string;
  readonly revision?: number;
}) {
  const { t } = useTranslation("integration");
  const id = useId();
  const [tab, setTab] = useState<ViewTab>("schematic");
  const [selected, setSelectedPart] = useState<string | null>(null);
  // Etapa 26.4: a net can be chosen too (in the schematic); a part and a net are never both chosen.
  const [net, setNetChoice] = useState<string | null>(null);
  const setSelected = (part: string | null) => {
    setSelectedPart(part);
    if (part) setNetChoice(null);
  };
  const setNet = (n: string | null) => {
    setNetChoice(n);
    if (n) setSelectedPart(null);
  };
  const parts = useMemo(() => props.state.parts ?? [], [props.state.parts]);
  const tabs: ViewTab[] = ["diagram", "schematic", "assembly", "code", "bom"];
  const netlist = useMemo(() => buildNetlist(props.state, catalog, { boardName: (b) => b, partName: (m) => m, pinNote: kitPinNote }), [props.state]);
  // The code's focus: a part's pins, or a net's pins on its first board.
  const { state, partLabel } = props;
  const focus = useMemo((): CodeFocus => {
    const part = parts.find((p) => p.id === selected);
    if (part) return { board: part.board, words: pinWords(state, catalog, part.board, new Set(), part.id), what: partLabel(part.id) };
    const n = net ? netlist.nets.find((x) => x.name === net) : undefined;
    if (!n) return { words: [] };
    const boardPins = n.nodes.flatMap((node) => {
      const c = netlist.components.find((x) => x.ref === node.ref && x.symbol === "board");
      const pin = c?.pins.find((x) => x.num === node.pin)?.board;
      return c?.board && pin ? [{ board: c.board, pin }] : [];
    });
    const board = boardPins[0]?.board;
    if (!board) return { words: [], what: n.name };
    return { board, words: pinWords(state, catalog, board, new Set(boardPins.filter((x) => x.board === board).map((x) => x.pin))), what: n.name };
  }, [parts, selected, net, netlist, state, partLabel]);
  const layout = props.state.layout ?? {};
  const benchLive = useBenchLive(props.state);
  const chosen = parts.find((p) => p.id === selected);
  const panel = (which: ViewTab) => {
    switch (which) {
      case "diagram":
        return <ProjectDiagram bare state={props.state} boardOf={props.boardOf} partLabel={props.partLabel} selected={selected} net={net} onSelect={setSelected} />;
      case "schematic":
        // Etapa 28B.6: the schematic first; the bench «this is how it will look» at its side.
        return (
          <div className={benchStyles.withReference}>
            <SchematicView
              name={props.name}
              state={props.state}
              boardOf={props.boardOf}
              selected={selected}
              onSelect={setSelected}
              partLabel={props.partLabel}
              {...(props.updated ? { updated: props.updated } : {})}
              {...(props.revision ? { revision: props.revision } : {})}
              net={net}
              onNet={setNet}
              {...(props.onLayout
                ? {
                    onMove: (block: string, offset: readonly [number, number]) => props.onLayout?.({ ...layout, schematic: { ...layout["schematic"], [block]: [offset[0], offset[1]] } }),
                    onArrange: () => {
                      const { schematic: _, ...rest } = layout;
                      props.onLayout?.(rest);
                    },
                  }
                : {})}
            />
            <BenchReference state={props.state} selected={selected} onSelect={setSelected} title={t("views.benchTitle", { name: props.name })} live={benchLive} />
          </div>
        );
      case "assembly":
        return <AssemblyView state={props.state} boardOf={props.boardOf} partLabel={props.partLabel} selected={selected} onSelect={setSelected} />;
      case "code":
        return props.code(focus);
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
      {chosen ? <PartPanel key={chosen.id} part={chosen} parts={props.state.parts} label={props.partLabel(chosen.id)} /> : null}
    </section>
  );
}
