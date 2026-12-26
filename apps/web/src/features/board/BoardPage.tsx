import { useTranslation } from "react-i18next";
import { type Board, runsLinux } from "@/domain/board";
import { DeleteBoardButton } from "@/features/board-kit/DeleteBoardButton";
import { TheoryList } from "@/features/theory/LessonTheory";
import { theoryOfBoard } from "@/features/theory/theory-map";
import { BoardContext } from "@/platform/use-board";
import { BackBar } from "@/ui/BackBar";
import { BoardPinout } from "./BoardPinout";
import { BoardThumb } from "./BoardThumb";
import { BoardSignalsProvider } from "./board-signals";
import { BoardLabs } from "./BoardLabs";
import { ModuleNote } from "./ModuleNote";
import { SimulationSupportNote } from "./SimulationSupportNote";
import { UseBoardButton } from "./UseBoardButton";
import styles from "./BoardPage.module.css";

type PeripheralStatus = "ok" | "partial" | "blocks" | "missing";

/**
 * One board, as its pack describes it: the pinout, the official documents and what the simulators
 * and the emulator cover. Every part of the page reads the board from the context it provides.
 */
export function BoardPage({ board }: { board: Board }) {
  const { t } = useTranslation();
  const emulator = board.simulation.emulator;
  const theory = theoryOfBoard(board.id);
  return (
    <BoardContext value={board}>
      <section className={styles.page} aria-labelledby="board-page-title">
        {/* Etapa 25.1: the way back to the gallery, before anything else on the page. */}
        <BackBar to="/boards" back={t("boardPage.allBoards")} section={t("boardPage.crumb")} current={board.name} />
        <header className={styles.head}>
          <div>
            <p className={styles.kicker}>{t("boardPage.label")}</p>
            <h2 id="board-page-title">{board.name}</h2>
            <p>
              {t(runsLinux(board) ? "boardPage.bySoc" : "boardPage.by", { vendor: board.vendor, mcu: board.display.variant })}
            </p>
          </div>
          <div className={styles.picture}>
            <BoardThumb board={board} />
          </div>
        </header>
        <div className={styles.actions}>
          <UseBoardButton board={board} />
          <DeleteBoardButton board={board} />
        </div>

        <ModuleNote />

        <BoardLabs />

        <div className={styles.columns}>
          {/* The pinout's RGB LED listens to the simulators: idle here, none is running. */}
          <BoardSignalsProvider>
            <BoardPinout pins={[]} usb={false} boot={false} />
          </BoardSignalsProvider>

          <div className={styles.facts}>
            <section aria-labelledby="board-docs">
              <h3 id="board-docs">{t("boardPage.datasheets")}</h3>
              <ul className={styles.list}>
                {board.datasheets.map((d) => (
                  <li key={d.url}>
                    <a href={d.url} target="_blank" rel="noopener noreferrer">
                      {d.title}
                    </a>
                    <span className="visually-hidden"> {t("about.newTab")}</span>
                  </li>
                ))}
              </ul>
            </section>

            {theory.length ? (
              <section aria-labelledby="board-theory">
                <h3 id="board-theory">{t("boardPage.theory")}</h3>
                <TheoryList links={theory} />
              </section>
            ) : null}
            <section aria-labelledby="board-sim">
              <h3 id="board-sim">{t("boardPage.simulation")}</h3>
              {board.simulation.behavioral ? <p>{t("boardPage.behavioral")}</p> : null}
              <SimulationSupportNote board={{ mcu: board.mcu, emulator }} brief />
              {emulator ? (
                <>
                  <dl className={styles.status}>
                    {Object.entries(emulator.peripherals).map(([name, status]) => (
                      <div key={name} data-status={status}>
                        <dt>
                          <code>{name}</code>
                        </dt>
                        <dd>{t(`boardPage.status.${status satisfies PeripheralStatus}`)}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : null}
            </section>

            <section aria-labelledby="board-tools">
              <h3 id="board-tools">{t("boardPage.toolchains")}</h3>
              <ul className={styles.list}>
                {board.toolchains.map((tc) => (
                  <li key={tc}>
                    <code>{tc}</code>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </section>
    </BoardContext>
  );
}
