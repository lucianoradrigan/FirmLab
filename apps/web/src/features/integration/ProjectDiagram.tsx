import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import type { ProjectState } from "@/domain/integration";
import { layoutDiagram } from "@/domain/project-diagram";
import styles from "./Diagram.module.css";

/** The project drawn: boards in a row, links as arcs labelled with their bus, parts under their board with their pins. */
export function ProjectDiagram(props: {
  readonly state: ProjectState;
  readonly boardOf: (id: string) => Board | undefined;
  readonly partLabel: (id: string) => string;
  /** Etapa 20.6: the part chosen in any view, marked here too. */
  readonly selected?: string | null;
  /** Inside the views' tabs, without its own heading. */
  readonly bare?: boolean;
}) {
  const { t, i18n } = useTranslation("integration");
  const { state, boardOf, partLabel } = props;
  const num = new Intl.NumberFormat(i18n.language);
  const d = layoutDiagram(state);
  const names = state.boards.map((id) => boardOf(id)?.display.short ?? id);
  const pinsOf = (partId: string) => {
    const part = state.parts?.find((p) => p.id === partId);
    const board = part ? boardOf(part.board) : undefined;
    if (!part) return "";
    return Object.values(part.pins)
      .filter(Boolean)
      .map((p) => board?.pinLabels[p] ?? p)
      .join(" · ");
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
          {d.wires.map((w) => (
            <g key={w.id}>
              <path className={styles.wire} d={w.d} />
              <text className={styles.pinLabel} x={w.lx} y={w.ly}>
                {pinsOf(w.part)}
              </text>
            </g>
          ))}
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
            <g key={p.id}>
              <rect className={styles.part} data-selected={p.id === props.selected || undefined} x={p.x} y={p.y} width={p.w} height={p.h} rx={6} />
              <text className={styles.partName} x={p.x + p.w / 2} y={p.y + p.h / 2 + 5} textAnchor="middle">
                {partLabel(p.id)}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}
