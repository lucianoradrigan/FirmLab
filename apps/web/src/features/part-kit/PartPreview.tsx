import type { ModulePack } from "@firmlab/pack-schema/module";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import { connectionOf, PAGE_BOARDS } from "@/domain/parts/pins";
import { layoutSchematic } from "@/domain/schematic/layout";
import { buildNetlist } from "@/domain/schematic/netlist";
import { schematicSvg } from "@/domain/schematic/svg";
import { getBoard } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import styles from "./part-kit.module.css";

/**
 * How FirmLab would wire the part being written, on each of the course's boards: the pin of each
 * signal and the schematic the projects would draw (the same engine as a part's own page).
 */
export function PartPreview({ part }: { readonly part: ModulePack }) {
  const { t } = useTranslation("part-kit");
  const { t: tp } = useTranslation("parts");
  const boards = PAGE_BOARDS.map((b) => getBoard(b)).filter((b): b is Board => b !== undefined);
  const [boardId, setBoardId] = useState<string>("esp32-s3-devkitc1");
  const board = boards.find((b) => b.id === boardId) ?? boards[0];
  const conn = board ? connectionOf(part, board, catalog.mcu(board.mcu)) : { pins: null };
  const src = (() => {
    if (!board || !conn.pins) return null;
    // The draft is not in the catalogue yet: a catalogue that knows it, for this drawing only.
    const withDraft = { ...catalog, module: (id: string) => (id === part.id ? part : catalog.module(id)) };
    const state = { boards: [board.id], links: [], increments: [], parts: [{ id: "p1", module: part.id, board: board.id, pins: { ...conn.pins } }] };
    const netlist = buildNetlist(state, withDraft, { boardName: () => board.display.short, partName: () => part.name });
    const sheet = layoutSchematic(netlist, { stack: "column", boardOf: () => board });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(schematicSvg(sheet, `${part.name} · ${board.display.short}`))}`;
  })();
  if (!board) return null;
  return (
    <div className={styles.preview}>
      <div className={styles.boardPick} role="group" aria-label={t("preview.board")}>
        {boards.map((b) => (
          <button key={b.id} type="button" aria-pressed={b.id === board.id} onClick={() => setBoardId(b.id)}>
            {b.display.short}
          </button>
        ))}
      </div>
      {conn.pins ? (
        <>
          <table className={styles.table}>
            <caption>{t("preview.caption", { name: part.name, board: board.display.short })}</caption>
            <thead>
              <tr>
                <th scope="col">{tp("connect.signal")}</th>
                <th scope="col">{tp("connect.pin")}</th>
                <th scope="col">{tp("connect.needs")}</th>
              </tr>
            </thead>
            <tbody>
              {part.signals.map((s) => (
                <tr key={s.name}>
                  <th scope="row">{s.name}</th>
                  <td>
                    <code>{conn.pins?.[s.name] ?? "—"}</code>
                  </td>
                  <td>{tp(`needs.${s.needs}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {src && <img className={styles.schematic} src={src} alt={t("preview.schematicAlt", { name: part.name, board: board.display.short })} />}
        </>
      ) : (
        <p>{tp(`connect.no.${conn.why ?? "pins"}`, { board: board.display.short })}</p>
      )}
    </div>
  );
}
