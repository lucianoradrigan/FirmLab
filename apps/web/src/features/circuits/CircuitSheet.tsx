import type { CircuitPack } from "@firmlab/pack-schema/circuit";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { bomCsv, circuitBom, circuitNetlist } from "@/domain/circuit/circuit";
import { kicadSchematic } from "@/domain/schematic/kicad-sch";
import { layoutCircuit } from "@/domain/schematic/layout";
import { schematicPdf } from "@/domain/schematic/pdf";
import { schematicSvg } from "@/domain/schematic/svg";
import { download } from "@/features/integration/views/download";
import { Shape } from "@/features/integration/views/SchematicShape";
import { usePanZoom } from "@/features/integration/views/use-pan-zoom";
import views from "@/features/integration/views/Views.module.css";
import { chipOf } from "@/platform/circuit-registry";
import { ScrollBox } from "@/ui/ScrollBox";
import styles from "./Circuits.module.css";

/** Línea P: a circuit drawn from its data, with its KiCad file and its parts list. */
export function CircuitSheet({ circuit }: { readonly circuit: CircuitPack }) {
  const { t, i18n } = useTranslation("circuits");
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  const { netlist, groups } = circuitNetlist(circuit, chipOf, lang);
  const title = { title: circuit.title[lang], date: new Date().toISOString().slice(0, 10), rev: "1" };
  const sheet = layoutCircuit(netlist, groups, { title });
  const frame = useRef<HTMLDivElement>(null);
  const blocks = sheet.drawing.blocks;
  const x = Math.min(...blocks.map((b) => b.x)) - 16;
  const y = Math.min(...blocks.map((b) => b.y)) - 16;
  const box = { x, y, w: Math.max(...blocks.map((b) => b.x + b.w)) - x + 16, h: Math.max(...blocks.map((b) => b.y + b.h)) - y + 16 };
  const pz = usePanZoom(frame, sheet.width, sheet.height, box);
  const v = pz.view;
  const bom = circuitBom(circuit, chipOf);
  const file = `firmlab-${circuit.id}`;
  return (
    <div className={views.view}>
      <div className={views.toolbar} role="toolbar" aria-label={t("sheet.tools")}>
        <button type="button" onClick={() => pz.zoom(1.4)} aria-label={t("sheet.zoomIn")}>
          +
        </button>
        <button type="button" onClick={() => pz.zoom(1 / 1.4)} aria-label={t("sheet.zoomOut")}>
          −
        </button>
        <button type="button" onClick={pz.fitStart}>
          {t("sheet.fit")}
        </button>
        <span className={views.spacer} />
        <button type="button" onClick={() => download(`${file}.kicad_sch`, kicadSchematic(sheet.drawing, file), "text/plain")}>
          {t("sheet.kicad")}
        </button>
        <button type="button" onClick={() => download(`${file}-bom.csv`, bomCsv(bom), "text/csv")}>
          {t("sheet.bom")}
        </button>
        <button type="button" onClick={() => download(`${file}.pdf`, schematicPdf(sheet, title.title).slice(), "application/pdf")}>
          PDF
        </button>
        <button type="button" onClick={() => download(`${file}.svg`, schematicSvg(sheet, title.title), "image/svg+xml")}>
          SVG
        </button>
      </div>
      {/* A pointer surface with its own keys: the arrows move the drawing. */}
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
      <div
        ref={frame}
        className={views.frame}
        role="application"
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={t("sheet.frame")}
        onKeyDown={(e) => {
          const by: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
          const d = by[e.key];
          if (d) pz.pan(d[0], d[1]);
          else if (e.key === "+") pz.zoom(1.4);
          else if (e.key === "-") pz.zoom(1 / 1.4);
          else return;
          e.preventDefault();
        }}
      >
        <svg className={views.schematic} viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`} role="img" aria-label={t("sheet.label", { parts: netlist.components.length, nets: netlist.nets.length })}>
          {sheet.items.map((it, i) => (
            <Shape key={i} it={it} selected={false} />
          ))}
        </svg>
      </div>
      <details className={styles.bom}>
        <summary>{t("sheet.parts")}</summary>
        <ScrollBox label={t("sheet.parts")}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t("sheet.refs")}</th>
                <th scope="col">{t("sheet.count")}</th>
                <th scope="col">{t("sheet.value")}</th>
                <th scope="col">{t("sheet.footprint")}</th>
              </tr>
            </thead>
            <tbody>
              {bom.map((l) => (
                <tr key={l.refs.join()}>
                  <th scope="row">{l.refs.join(", ")}</th>
                  <td>{l.refs.length}</td>
                  <td>{l.datasheet ? <a href={l.datasheet.url}>{l.value}</a> : l.value}</td>
                  <td>
                    <code>{l.footprint}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>
      </details>
    </div>
  );
}
