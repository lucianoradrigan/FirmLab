import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { Board } from "@/domain/board";
import type { BoardSimulation } from "@/domain/project-wiring";
import { ENGINES } from "@/domain/simulation-support";
import { boardStore } from "@/platform/board-store";
import styles from "./Integration.module.css";
import { GUIDED_PATH } from "@/features/labs/paths";

/** Where each board of the project runs in this browser, and which of its parts the emulator models. */
export function ProjectSimulation(props: {
  readonly sim: readonly BoardSimulation[];
  readonly boardOf: (id: string) => Board | undefined;
  readonly partName: (id: string) => string;
}) {
  const { t } = useTranslation("integration");
  const navigate = useNavigate();
  const { sim, boardOf, partName } = props;
  if (!sim.length) return null;
  return (
    <section aria-labelledby="sim-title" className={styles.section}>
      <div className={styles.sectionHead}>
        <h3 id="sim-title">{t("sim.title")}</h3>
        <p>{t("sim.hint")}</p>
      </div>
      <ul className={styles.sim}>
        {sim.map((s) => {
          const board = boardOf(s.board);
          const name = board?.display.short ?? s.board;
          return (
            <li key={s.board}>
              <span>{s.engine ? t("sim.engine", { board: name, engine: ENGINES[s.engine]?.name ?? s.engine }) : t("sim.none", { board: name })}</span>
              {s.parts.length ? (
                <ul>
                  {s.parts.map((p) => (
                    <li key={p.part}>{t(p.simulated ? "sim.part" : "sim.partNo", { part: partName(p.part) })}</li>
                  ))}
                </ul>
              ) : null}
              {board ? (
                <p>
                  <button
                    type="button"
                    className={styles.quiet}
                    onClick={() => {
                      boardStore.set(board.id);
                      void navigate(GUIDED_PATH);
                    }}
                  >
                    {t("sim.open")}
                  </button>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
