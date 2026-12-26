import { MCUS } from "@/platform/mcu-registry";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { getBoard } from "@/platform/board-registry";
import { BoardExplorer } from "@/features/home/board3d/BoardExplorer";
import { TrackCard } from "@/features/home/TrackCard";
import { useTracks } from "@/features/navigation/use-tracks";
import { useTicks } from "@/features/progress/progress-store";
import { useBoard } from "@/platform/use-board";
import styles from "./BoardPage.module.css";

/**
 * A board's labs and its 3D model, on its own page: every track written for it with its lessons,
 * one click from the gallery. A board without lessons of its own says so instead of an empty list.
 */
export function BoardLabs() {
  const { t } = useTranslation();
  const board = useBoard();
  const tracks = useTracks();
  // Línea P: a bare module runs the labs of the board that carries it.
  const host = board.runsAs ? getBoard(board.runsAs) : undefined;
  const ticks = useTicks();
  const lessons = tracks.flatMap((track) => track.lessons ?? []);
  return (
    <>
      <section className={styles.model} aria-labelledby="board-model">
        <h3 id="board-model">{t("boardPage.model")}</h3>
        <BoardExplorer key={board.id} lessons={lessons} />
      </section>
      <section aria-labelledby="board-labs">
        <h3 id="board-labs">{t("boardPage.labs")}</h3>
        {tracks.length ? (
          <div className={styles.tracks}>
            {tracks.map(({ track, lessons }) => (
              <TrackCard key={track.id} track={track} lessons={lessons} ticks={ticks} />
            ))}
          </div>
        ) : host ? (
          <p>
            {t("boardPage.module.labs", { board: host.display.short })} <Link to={`/boards/${host.id}`}>{t("boardPage.module.labsGo", { board: host.display.short })}</Link>
          </p>
        ) : (
          <p>{t("boardPage.noLabs", { mcu: MCUS.get(board.mcu)?.name ?? board.display.family })}</p>
        )}
      </section>
    </>
  );
}
