import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import type { ProjectState } from "@/domain/integration";
import { BUS_ORDER } from "@/domain/schematic/colors";
import { kicadSchematic } from "@/domain/schematic/kicad-sch";
import { type Item, labelWidth, layoutSchematic } from "@/domain/schematic/layout";
import { liveNets, liveText } from "@/domain/schematic/live";
import { buildNetlist, kicadNetlist } from "@/domain/schematic/netlist";
import { schematicPdf } from "@/domain/schematic/pdf";
import { schematicSvg } from "@/domain/schematic/svg";
import { kitPinNote } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import { useModuleText } from "../module-text";
import { download, fileSlug } from "./download";
import { useProjectLive } from "./project-live";
import { usePanZoom } from "./use-pan-zoom";
import styles from "./Views.module.css";

// Etapa 20.5: the project's schematic, generated from its wiring: zoom and pan inside the frame,
// the simulation's state on each net label (level, duty, volts, the last I²C transaction: in text
// and with an icon, not only colour), the selection shared with the other views, and the exports.

function Shape({ it, selected }: { readonly it: Item; readonly selected: boolean }) {
  const cls = [styles[`r_${it.role}`], it.bus ? styles[`b_${it.bus}`] : undefined, selected ? styles.sel : undefined].filter(Boolean).join(" ");
  const n = it.n;
  const common = { className: cls, "data-part": it.part };
  switch (it.kind) {
    case "line":
      return <line {...common} x1={n[0]} y1={n[1]} x2={n[2]} y2={n[3]} />;
    case "rect":
      return <rect {...common} x={n[0]} y={n[1]} width={n[2]} height={n[3]} />;
    case "poly":
      return <polygon {...common} data-fill={it.fill || undefined} points={n.join(" ")} />;
    case "circle":
      return <circle {...common} data-fill={it.fill || undefined} cx={n[0]} cy={n[1]} r={n[2]} />;
    case "text":
      return (
        <text {...common} x={n[0]} y={n[1]} textAnchor={it.anchor} fontSize={it.size} fontWeight={it.bold ? 700 : undefined}>
          {it.text}
        </text>
      );
  }
}

export function SchematicView(props: {
  readonly name: string;
  readonly state: ProjectState;
  readonly boardOf: (id: string) => Board | undefined;
  readonly selected: string | null;
  readonly onSelect: (part: string | null) => void;
  /** A part's name for the notes (Etapa 23.4). */
  readonly partLabel?: (id: string) => string;
  /** Etapa 26.3: for the title block. */
  readonly updated?: string;
  readonly revision?: number;
}) {
  const { t } = useTranslation("integration");
  const moduleText = useModuleText();
  const { state, boardOf, selected } = props;
  const netlist = useMemo(
    () =>
      buildNetlist(state, catalog, {
        boardName: (id) => boardOf(id)?.display.short ?? id,
        partName: (m) => moduleText.name(m),
        pinNote: kitPinNote,
      }),
    [state, boardOf, moduleText],
  );
  // A phone's frame is taller than wide: the boards go one under the other, on portrait paper.
  const [narrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 700px)").matches);
  // Etapa 26.3: a sheet with its title block: the project's name, the day it last changed, and its
  // revision (one more than the saved increments).
  const title = useMemo(
    () => ({ title: props.name, date: (props.updated ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10), rev: String(props.revision ?? 1) }),
    [props.name, props.updated, props.revision],
  );
  const offsets = state.layout?.["schematic"];
  const sheet = useMemo(() => layoutSchematic(netlist, { stack: narrow ? "column" : "row", boardOf, title, ...(offsets ? { offsets } : {}) }), [netlist, narrow, boardOf, title, offsets]);
  // The files always on landscape paper, whatever the screen.
  const fileSheet = () => (narrow ? layoutSchematic(netlist, { stack: "row", boardOf, title, ...(offsets ? { offsets } : {}) }) : sheet);
  const live = liveNets(netlist, useProjectLive());
  const frame = useRef<HTMLDivElement>(null);
  const tap = useRef<{ x: number; y: number; part: string | null } | null>(null);
  // First the drawing itself (its blocks), not the whole sheet; «Whole sheet» shows the paper.
  const content = useMemo(() => {
    const bs = sheet.drawing.blocks;
    if (!bs.length) return undefined;
    const x = Math.min(...bs.map((b) => b.x)) - 20;
    const y = Math.min(...bs.map((b) => b.y)) - 20;
    return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x + 20, h: Math.max(...bs.map((b) => b.y + b.h)) - y + 20 };
  }, [sheet]);
  const pz = usePanZoom(frame, sheet.width, sheet.height, content);
  const v = pz.view;
  const buses = BUS_ORDER.filter((b) => netlist.nets.some((n) => n.bus === b));
  const slug = fileSlug(props.name);
  const selBox = selected ? [...sheet.boxes.values()].find((b) => b.part === selected) : undefined;
  const busy = [...live.values()].filter((l) => l.activity).length;

  if (state.boards.length === 0) return <p>{t("schematic.empty")}</p>;
  return (
    <div className={styles.view}>
      <div className={styles.toolbar} role="toolbar" aria-label={t("schematic.tools")}>
        <button type="button" onClick={() => pz.zoom(1.4)} aria-label={t("schematic.zoomIn")}>
          +
        </button>
        <button type="button" onClick={() => pz.zoom(1 / 1.4)} aria-label={t("schematic.zoomOut")}>
          −
        </button>
        <button type="button" onClick={pz.fitStart}>
          {t("schematic.fitDrawing")}
        </button>
        <button type="button" onClick={pz.fit}>
          {t("schematic.fit")}
        </button>
        {selBox ? (
          <button type="button" onClick={() => pz.focus(selBox)}>
            {t("schematic.toSelected")}
          </button>
        ) : null}
        <span className={styles.spacer} />
        <button type="button" onClick={() => download(`${slug}.svg`, schematicSvg(fileSheet(), props.name), "image/svg+xml")}>
          SVG
        </button>
        <button type="button" onClick={() => download(`${slug}.pdf`, schematicPdf(fileSheet(), props.name).slice(), "application/pdf")}>
          PDF
        </button>
        <button type="button" onClick={() => download(`${slug}.net`, kicadNetlist(netlist, slug), "text/plain")} title={t("schematic.netHint")}>
          {t("schematic.net")}
        </button>
        <button type="button" onClick={() => download(`${slug}.kicad_sch`, kicadSchematic(fileSheet().drawing, slug), "text/plain")}>
          {t("schematic.sch")}
        </button>
      </div>
      <div
        ref={frame}
        className={styles.frame}
        data-testid="schematic-frame"
        // A tap (not a drag) on a part selects it; on the paper, clears the selection. The keyboard
        // selects from the parts list above the views.
        onPointerDown={(e) => {
          // Read the part now: the drag captures the pointer, and the release lands on the frame.
          tap.current = { x: e.clientX, y: e.clientY, part: (e.target as Element).closest("[data-part]")?.getAttribute("data-part") ?? null };
        }}
        onPointerUp={(e) => {
          const start = tap.current;
          tap.current = null;
          if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;
          props.onSelect(start.part);
        }}
      >
        <svg
          className={styles.schematic}
          viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`}
          role="img"
          aria-label={t("schematic.label", { parts: netlist.components.length, nets: netlist.nets.length })}
        >
          {selBox ? <rect className={styles.selBox} x={selBox.x - 8} y={selBox.y - 14} width={selBox.w + 16} height={selBox.h + 22} rx={6} /> : null}
          {sheet.items.map((it, i) => (
            <Shape key={i} it={it} selected={!!selected && it.part === selected} />
          ))}
          {sheet.labels.map((l) => {
            const state = live.get(l.net);
            const text = liveText(state);
            if (!text) return null;
            const w = labelWidth(l.net);
            const x = l.side === "right" ? l.x + w + 14 : l.x - w - 14;
            const y = l.y + 3.5;
            return (
              <text
                key={`${l.net}-${l.x}-${l.y}`}
                className={[styles.live, state?.activity ? styles.busy : undefined, state?.level === 1 ? styles.high : undefined].filter(Boolean).join(" ")}
                x={x}
                y={y}
                textAnchor={l.side === "left" ? "end" : "start"}
              >
                {text}
              </text>
            );
          })}
        </svg>
      </div>
      <ul className={styles.legend} aria-label={t("schematic.legend")}>
        {buses.map((b) => (
          <li key={b}>
            <span className={`${styles.swatch} ${styles[`s_${b}`] ?? ""}`} aria-hidden="true" />
            {t(`schematic.bus.${b}`)}
          </li>
        ))}
      </ul>
      <p className={styles.status} role="status" aria-live="polite">
        {busy ? t("schematic.busy", { count: busy }) : live.size ? t("schematic.live", { count: live.size }) : t("schematic.idle")}
      </p>
      {netlist.notes.length ? (
        <ul className={styles.notes}>
          {netlist.notes.map((note) => {
            // Etapa 23.4: a divider FirmLab drew because the part's output is above the board's logic.
            if (note.startsWith("divider-suggested:")) return <li key={note}>{t("schematic.dividerSuggested", { part: props.partLabel?.(note.split(":")[1] ?? "") ?? note.split(":")[1] })}</li>;
            const [kind, board = "", ohms = ""] = note.split(":");
            // Etapa 26.1: the pull-ups the user turned off (the parts bring their own).
            if (kind === "pullups-none") return <li key={note}>{t("schematic.pullupsNone", { board: boardOf(board)?.display.short ?? board })}</li>;
            return <li key={note}>{t("schematic.boardPullups", { board: boardOf(board)?.display.short ?? board, ohms: (Number(ohms) / 1000).toLocaleString() })}</li>;
          })}
        </ul>
      ) : null}
    </div>
  );
}
