import { useTranslation } from "react-i18next";
import { type SimulationInput, simulationSupport } from "@/domain/simulation-support";
import { MCUS } from "@/platform/mcu-registry";
import styles from "./SimulationSupportNote.module.css";

/**
 * Where a board runs (Etapa 13.8): the same sentence on the board's page, the wizard and a project.
 * `brief` leaves out the peripheral lists, for a page that shows them as a table.
 */
export function SimulationSupportNote({ board, brief = false }: { readonly board: SimulationInput; readonly brief?: boolean }) {
  const { t } = useTranslation();
  const s = simulationSupport(board, MCUS);
  const mcu = MCUS.get(board.mcu)?.name ?? board.mcu;
  const where = s.runs ? t(`simSupport.runs.${s.runs}`) : "";
  return (
    <div className={styles.note} data-source={s.source}>
      <p>
        {s.source === "board"
          ? t("simSupport.board", { engine: s.name, where })
          : s.source === "chip"
            ? t("simSupport.chip", { mcu, engine: s.name, where })
            : t("simSupport.none", { mcu })}
      </p>
      {s.mismatch && s.chipEngine ? <p role="alert">{t("simSupport.mismatch", { mcu, engine: s.chipEngine })}</p> : null}
      {s.source === "board" && !brief ? (
        <ul className={styles.lists}>
          <li>
            <b>{t("simSupport.ok")}</b> {s.ok.join(", ")}
          </li>
          {s.partial.length ? (
            <li>
              <b>{t("simSupport.partial")}</b> {s.partial.join(", ")}
            </li>
          ) : null}
          {s.missing.length ? (
            <li>
              <b>{t("simSupport.missing")}</b> {s.missing.join(", ")}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
