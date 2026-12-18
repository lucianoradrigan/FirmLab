import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import type { ProjectState } from "@/domain/integration";
import { diagramConnections, layoutDiagram } from "@/domain/project-diagram";
import { mcuPinOf } from "@/domain/project-wiring";
import { buildNetlist } from "@/domain/schematic/netlist";
import { kitPinNote } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import styles from "./Diagram.module.css";
import { useModuleText } from "./module-text";

/**
 * The project drawn (Etapa 26.1): boards in a row, links as arcs labelled with their bus, and under
 * each board a rail with one branch per part, in its bus's colour, with every pin written out.
 * It draws the project's netlist, like the schematic, the 3D and the code.
 */
export function ProjectDiagram(props: {
  readonly state: ProjectState;
  readonly boardOf: (id: string) => Board | undefined;
  readonly partLabel: (id: string) => string;
  /** Etapa 20.6: the part chosen in any view, marked here too. */
  readonly selected?: string | null;
  /** Etapa 26.4: the net chosen in any view: the branches that use it are marked. */
  readonly net?: string | null;
  readonly onSelect?: (part: string | null) => void;
  /** Inside the views' tabs, without its own heading. */
  readonly bare?: boolean;
}) {
  const { t, i18n } = useTranslation("integration");
  const moduleText = useModuleText();
  const { state, boardOf, partLabel } = props;
  const num = new Intl.NumberFormat(i18n.language);
  const conn = useMemo(() => {
    const n = buildNetlist(state, catalog, { boardName: (id) => boardOf(id)?.display.short ?? id, partName: (m) => moduleText.name(m), pinNote: kitPinNote });
    return diagramConnections(state, n, (b, pin) => boardOf(b)?.pinLabels[pin] ?? mcuPinOf(pin));
  }, [state, boardOf, moduleText]);
  const d = layoutDiagram(state, conn);
  const names = state.boards.map((id) => boardOf(id)?.display.short ?? id);
  const sub = (id: string) => {
    const c = conn.get(id);
    if (!c) return "";
    const part = state.parts?.find((x) => x.id === id);
    const bus = c.bus === "gnd" || c.bus === "power" ? "" : t(`schematic.bus.${c.bus}`);
    const addr = part?.address !== undefined ? ` 0x${part.address.toString(16).toUpperCase()}` : "";
    const volts = c.volts !== undefined ? ` · ${num.format(c.volts)} V` : "";
    return `${bus}${addr}${volts}`;
  };
  return (
    <section aria-labelledby={props.bare ? undefined : "diagram-title"} aria-label={props.bare ? t("diagram.title") : undefined} className={styles.section}>
      {props.bare ? null : (
        <div className={styles.head}>
          <h3 id="diagram-title">{t("diagram.title")}</h3>
          <p>{t("diagram.hint")}</p>
        </div>
      )}
      <div className={styles.scroll}>
        <svg
          className={styles.svg}
          viewBox={`0 0 ${d.width} ${d.height}`}
          width={d.width}
          height={d.height}
          role="img"
          aria-label={t("diagram.label", { boards: names.join(", ") })}
        >
          {d.links.map((l) => {
            const link = state.links[l.index];
            return (
              <g key={l.id}>
                <path className={styles.link} d={l.d} />
                <text className={styles.linkLabel} x={l.lx} y={l.ly} textAnchor="middle">
                  {link ? t(`buses.${link.bus}`) : ""}
                </text>
              </g>
            );
          })}
          {d.rails.map((r) => (
            <path key={r.board} className={styles.rail} d={r.d} />
          ))}
          {d.wires.map((w) => {
            const on = (!!props.net && conn.get(w.part)?.pins.some((p) => p.net === props.net)) || w.part === props.selected;
            return (
              <g key={w.id} data-net-on={on || undefined}>
                <path className={`${styles.wire} ${styles[`w_${w.bus}`] ?? ""}`} d={w.d} />
                <text className={styles.pinLabel} x={w.lx} y={w.ly}>
                  {w.text}
                </text>
              </g>
            );
          })}
          {d.boards.map((b) => {
            const board = boardOf(b.id);
            return (
              <g key={b.id}>
                <rect className={styles.board} x={b.x} y={b.y} width={b.w} height={b.h} rx={8} />
                <text className={styles.boardName} x={b.x + b.w / 2} y={b.y + 28} textAnchor="middle">
                  {board?.display.short ?? b.id}
                </text>
                <text className={styles.boardMeta} x={b.x + b.w / 2} y={b.y + 48} textAnchor="middle">
                  {board?.display.family ?? ""}
                  {board?.logicVolts ? ` · ${num.format(board.logicVolts)} V` : ""}
                </text>
              </g>
            );
          })}
          {d.parts.map((p) => (
            <g key={p.id} data-part={p.id} onClick={props.onSelect ? () => props.onSelect?.(p.id === props.selected ? null : p.id) : undefined} className={props.onSelect ? styles.pickable : undefined}>
              <rect className={styles.part} data-selected={p.id === props.selected || undefined} x={p.x} y={p.y} width={p.w} height={p.h} rx={6} />
              <text className={styles.partName} x={p.x + p.w / 2} y={p.y + 19} textAnchor="middle">
                {partLabel(p.id)}
              </text>
              <text className={styles.partSub} x={p.x + p.w / 2} y={p.y + 35} textAnchor="middle">
                {sub(p.id)}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}
