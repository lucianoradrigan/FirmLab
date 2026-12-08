import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { findTrack, trackOfLesson } from "@/content/tracks";
import type { TrackId } from "@/domain/lesson";
import { THEORY_MAP } from "@/features/theory/theory-map";
import { useBoardList } from "@/platform/board-store";
import { useBoard } from "@/platform/use-board";
import { equivalentLessons, homeBoardOf } from "./equivalents";
import { OtherBoardNotice } from "./OtherBoardNotice";
import styles from "./OtherBoardNotice.module.css";

/**
 * A lesson's pages, when its track is on the active board. A lab written for another board (a
 * link from the theory, a shared URL) shows whose it is, a switch, and the active board's labs on
 * the same theory: never the other board's pinout under the active board's name.
 */
export function TrackBoard({ track, lessonId, children }: { track: TrackId; lessonId: string; children: ReactNode }) {
  const { t } = useTranslation();
  const board = useBoard();
  const boards = useBoardList();
  if (board.tracks.includes(track)) return children;
  const owner = homeBoardOf(track, boards);
  const similar = equivalentLessons(lessonId, board, THEORY_MAP, trackOfLesson);
  return (
    <OtherBoardNotice
      owner={owner}
      title={t("otherBoard.lessonTitle", { id: lessonId, board: owner?.display.short ?? "" })}
      body={t("otherBoard.lessonBody", { track: t(`tracks.${findTrack(track)?.id ?? track}.title`), active: board.display.short })}
    >
      {similar.length ? (
        <>
          <h3 className={styles.sub}>{t("otherBoard.similar", { board: board.display.short })}</h3>
          <ul className={styles.list}>
            {similar.map((id) => (
              <li key={id}>
                <Link to={`/lessons/${id}`}>{id}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </OtherBoardNotice>
  );
}
