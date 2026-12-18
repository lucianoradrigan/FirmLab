import { useEffect, useMemo, useRef, useState } from "react";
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
  // Etapa 26.4: its block (to move it) and its net (to choose it; only wires and labels).
  const common = { className: cls, "data-part": it.part, "data-block": it.block, "data-net": it.role === "wire" || it.role === "label" ? it.net : undefined };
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

/** Etapa 26.4: the pins of the net under the pointer, and its voltage. */
function NetTip({ info, x, y }: { readonly info: { readonly name: string; readonly volts?: number | undefined; readonly pins: readonly string[] } | null; readonly x: number; readonly y: number }) {
  if (!info) return null;
  return (
    <div className={styles.netTip} style={{ left: x + 14, top: y + 14 }} role="tooltip">
      <strong>{info.name}</strong>
      {info.volts !== undefined ? <span> · {info.volts.toLocaleString()} V</span> : null}
      <ul>
        {info.pins.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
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
  /** Etapa 26.4: the net chosen in any view. */
  readonly net?: string | null;
  readonly onNet?: (net: string | null) => void;
  /** Etapa 26.4: a block moved, as its new offset from where FirmLab puts it (absent: read-only). */
  readonly onMove?: (block: string, offset: readonly [number, number]) => void;
  /** Etapa 26.4: FirmLab's own layout again (the moves forgotten; the project's undo brings them back). */
  readonly onArrange?: () => void;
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
  const tap = useRef<{ x: number; y: number; target: Element } | null>(null);
  // Etapa 26.4: the block chosen when it is not a part's (a board, its pull-ups), the one being
  // dragged (how far, in sheet units), and the net under the pointer.
  const [blockSel, setBlockSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ readonly block: string; readonly x0: number; readonly y0: number; readonly dx: number; readonly dy: number } | null>(null);
  const [hover, setHover] = useState<{ readonly net: string; readonly x: number; readonly y: number } | null>(null);
  const blocks = sheet.drawing.blocks;
  const active = selected ? blocks.find((b) => b.part === selected)?.id : blockSel && blocks.some((b) => b.id === blockSel) ? blockSel : undefined;
  const canMove = !!props.onMove;
  const blockOf = (el: Element) => el.closest("[data-block]")?.getAttribute("data-block") ?? null;
  // A drag on the chosen block moves it; anywhere else, it pans.
  const ignore = useRef<((el: Element) => boolean) | null>(null);
  useEffect(() => {
    ignore.current = (el) => canMove && !!active && blockOf(el) === active;
  }, [canMove, active]);
  const moveBy = (block: string, dx: number, dy: number) => {
    const o = offsets?.[block] ?? [0, 0];
    if (dx || dy) props.onMove?.(block, [o[0] + dx, o[1] + dy]);
  };
  const blockName = (id: string) => {
    const b = blocks.find((x) => x.id === id);
    if (b?.part) return props.partLabel?.(b.part) ?? b.part;
    if (id.startsWith("i2c:")) return t("schematic.pullupsBlock", { board: boardOf(id.slice(4))?.display.short ?? id.slice(4) });
    return boardOf(id)?.display.short ?? id;
  };
  // A net's pins (its components' references and pin names) and its voltage, for the hover and the choice.
  const netInfo = (name: string) => {
    const n = netlist.nets.find((x) => x.name === name);
    if (!n) return null;
    const pins = n.nodes.map((node) => {
      const c = netlist.components.find((x) => x.ref === node.ref);
      const pin = c?.pins.find((x) => x.num === node.pin);
      return `${node.ref} ${pin?.name ?? node.pin}`;
    });
    return { name, volts: n.volts, pins };
  };
  const chosenNet = props.net ? netInfo(props.net) : null;
  // First the drawing itself (its blocks), not the whole sheet; «Whole sheet» shows the paper.
  const content = useMemo(() => {
    const bs = sheet.drawing.blocks;
    if (!bs.length) return undefined;
    const x = Math.min(...bs.map((b) => b.x)) - 20;
    const y = Math.min(...bs.map((b) => b.y)) - 20;
    return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x + 20, h: Math.max(...bs.map((b) => b.y + b.h)) - y + 20 };
  }, [sheet]);
  const pz = usePanZoom(frame, sheet.width, sheet.height, content, { ignore });
  const v = pz.view;
  const buses = BUS_ORDER.filter((b) => netlist.nets.some((n) => n.bus === b));
  const slug = fileSlug(props.name);
  const selBlock = active ? blocks.find((b) => b.id === active) : undefined;
  const selBox = selBlock ? { ...selBlock, x: selBlock.x + (drag?.block === selBlock.id ? drag.dx : 0), y: selBlock.y + (drag?.block === selBlock.id ? drag.dy : 0) } : undefined;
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
        {props.onArrange ? (
          <button type="button" onClick={props.onArrange} disabled={!offsets || Object.keys(offsets).length === 0} title={t("schematic.arrangeHint")}>
            {t("schematic.arrange")}
          </button>
        ) : null}
        {props.onNet ? (
          <label className={styles.pick}>
            <span>{t("schematic.netPick")}</span>
            <select value={props.net ?? ""} onChange={(e) => props.onNet?.(e.target.value || null)}>
              <option value="">—</option>
              {netlist.nets.map((n) => (
                <option key={n.name} value={n.name}>
                  {n.name}
                </option>
              ))}
            </select>
          </label>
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
      {/* Etapa 26.4: a pointer surface (role application) with its own keys: the arrows move the chosen block. */}
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
      <div
        ref={frame}
        className={styles.frame}
        data-testid="schematic-frame"
        role="application"
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={canMove ? t("schematic.frameMove") : t("schematic.frameLabel")}
        aria-describedby={active ? `${slug}-sel` : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            props.onSelect(null);
            setBlockSel(null);
            props.onNet?.(null);
            return;
          }
          const step = e.shiftKey ? 50 : 10;
          const by: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
          const d = by[e.key];
          if (!d || !active || !canMove) return;
          e.preventDefault();
          moveBy(active, d[0], d[1]);
        }}
        // A tap (not a drag) chooses: a wire or a label, its net; a symbol, its part or its block; the
        // paper, nothing. A drag on the chosen block moves it.
        onPointerDown={(e) => {
          // Read the target now: the drag captures the pointer, and the release lands on the frame.
          const target = e.target as Element;
          tap.current = { x: e.clientX, y: e.clientY, target };
          if (canMove && active && blockOf(target) === active) {
            frame.current?.setPointerCapture(e.pointerId);
            setDrag({ block: active, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 });
          }
        }}
        onPointerMove={(e) => {
          const r = frame.current?.getBoundingClientRect();
          if (!r) return;
          if (drag) {
            const k = v.w / r.width;
            setDrag({ ...drag, dx: Math.round(((e.clientX - drag.x0) * k) / 10) * 10, dy: Math.round(((e.clientY - drag.y0) * k) / 10) * 10 });
            return;
          }
          if (e.pointerType !== "mouse") return;
          const net = (e.target as Element).closest("[data-net]")?.getAttribute("data-net");
          setHover(net ? { net, x: e.clientX - r.left, y: e.clientY - r.top } : null);
        }}
        onPointerLeave={() => setHover(null)}
        onPointerUp={(e) => {
          const start = tap.current;
          tap.current = null;
          if (drag) {
            setDrag(null);
            if (drag.dx || drag.dy) {
              moveBy(drag.block, drag.dx, drag.dy);
              return;
            }
          }
          if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;
          const net = start.target.closest("[data-net]")?.getAttribute("data-net") ?? null;
          const part = start.target.closest("[data-part]")?.getAttribute("data-part") ?? null;
          const block = blockOf(start.target);
          if (net && props.onNet) {
            props.onNet(net);
            return;
          }
          props.onSelect(part);
          setBlockSel(part ? null : block);
          if (!part && !block) props.onNet?.(null);
        }}
      >
        <svg
          className={styles.schematic}
          viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`}
          role="img"
          aria-label={t("schematic.label", { parts: netlist.components.length, nets: netlist.nets.length })}
        >
          {selBox ? <rect className={styles.selBox} x={selBox.x - 8} y={selBox.y - 14} width={selBox.w + 16} height={selBox.h + 22} rx={6} /> : null}
          {sheet.items.map((it, i) => {
            const on = (!!selected && it.part === selected) || (!!props.net && it.net === props.net) || (!selected && !!active && it.block === active && it.role !== "wire");
            const shape = <Shape key={i} it={it} selected={on} />;
            return drag && it.block === drag.block ? (
              <g key={i} transform={`translate(${drag.dx} ${drag.dy})`}>
                {shape}
              </g>
            ) : (
              shape
            );
          })}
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
        {hover ? (
          <NetTip info={netInfo(hover.net)} x={hover.x} y={hover.y} />
        ) : null}
      </div>
      {active || chosenNet ? (
        <p id={`${slug}-sel`} className={styles.selInfo} aria-live="polite">
          {chosenNet ? (
            <>
              <strong>{chosenNet.name}</strong>
              {chosenNet.volts !== undefined ? ` · ${chosenNet.volts.toLocaleString()} V` : ""} · {chosenNet.pins.join(", ")}
            </>
          ) : active ? (
            <>
              <strong>{blockName(active)}</strong> · {canMove ? t("schematic.moveHint") : null}
            </>
          ) : null}
        </p>
      ) : null}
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
