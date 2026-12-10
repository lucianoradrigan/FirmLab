import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useQueries } from "@tanstack/react-query";
import { trackLessonsQuery } from "@/content/queries";
import { useLocale } from "@/i18n/use-locale";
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
  const locale = useLocale();
  const compatible = board.tracks.includes(track);
  const similar = compatible ? [] : equivalentLessons(lessonId, board, THEORY_MAP, trackOfLesson);
  const tracks = [...new Set(similar.flatMap((id) => trackOfLesson(id) ?? []))];
  const results = useQueries({ queries: tracks.map((id) => trackLessonsQuery(id, locale)) });
  if (compatible) return children;
  const owner = homeBoardOf(track, boards);
  const alternatives = results.flatMap((result) => result.data ?? []);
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
                <Link to={`/lessons/${id}`}>{alternatives.find((lesson) => lesson.id === id)?.title ?? id} · {board.display.short}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </OtherBoardNotice>
  );
}
