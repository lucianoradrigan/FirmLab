import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import type { ProjectState } from "@/domain/integration";
import { bomOf, buildNetlist } from "@/domain/schematic/netlist";
import { kitPinNote } from "@/platform/board-registry";
import { catalog } from "@/platform/module-registry";
import { useModuleText } from "../module-text";
import styles from "./Views.module.css";

// Etapa 26.1: the project's parts list, from the same netlist as the other views: the boards, the
// parts, and what FirmLab added for the circuit to work (each LED's resistor, the I²C pull-ups, a
// divider, a level shifter), each with its references as in the schematic.

export function BomView(props: {
  readonly state: ProjectState;
  readonly boardOf: (id: string) => Board | undefined;
  readonly selected?: string | null;
  readonly onSelect?: (part: string | null) => void;
}) {
  const { t } = useTranslation("integration");
  const moduleText = useModuleText();
  const { state, boardOf } = props;
  const lines = useMemo(
    () => bomOf(buildNetlist(state, catalog, { boardName: (id) => boardOf(id)?.display.short ?? id, partName: (m) => moduleText.name(m), pinNote: kitPinNote })),
    [state, boardOf, moduleText],
  );
  if (!lines.length) return <p>{t("schematic.empty")}</p>;
  return (
    <table className={styles.bom}>
      <caption className="visually-hidden">{t("bom.title")}</caption>
      <thead>
        <tr>
          <th scope="col">{t("bom.qty")}</th>
          <th scope="col">{t("bom.refs")}</th>
          <th scope="col">{t("bom.value")}</th>
          <th scope="col">{t("bom.why")}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.refs.join(",")} data-selected={(l.part && l.part === props.selected) || undefined}>
            <td>{l.refs.length}</td>
            <td>
              {l.part && props.onSelect ? (
                <button type="button" className={styles.linkish} onClick={() => props.onSelect?.(l.part === props.selected ? null : (l.part ?? null))}>
                  {l.refs.join(", ")}
                </button>
              ) : (
                l.refs.join(", ")
              )}
            </td>
            <td>{l.value}</td>
            <td>{l.note ? t(`bom.note.${l.note}`, { defaultValue: l.note }) : l.symbol === "board" ? t("bom.board") : t("bom.part")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
