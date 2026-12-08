import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { trackOfLesson } from "@/content/tracks";
import type { KitItemId } from "@/content/kit";
import { homeBoardOf } from "@/features/board/equivalents";
import { getBoard } from "@/platform/board-registry";
import { useActiveBoard, useBoardList } from "@/platform/board-store";
import { practiceOf } from "./theory-map";
import styles from "./theory.module.css";

/**
 * Beside a unit: the labs that put it into practice (the active board's first; another board's
 * say whose they are), the boards it is about, the kit parts it needs.
 */
export function PracticeCard({ course, unit }: { course: string; unit: string }) {
  const { t } = useTranslation("theory");
  const { t: tc } = useTranslation();
  const { t: th } = useTranslation("home");
  const active = useActiveBoard();
  const all = useBoardList();
  const link = practiceOf(course, unit);
  if (!link) return null;
  const lessons = (link.lessons ?? []).map((id) => {
    const track = trackOfLesson(id);
    const mine = track ? active.tracks.includes(track) : false;
    return { id, track, owner: mine || !track ? undefined : homeBoardOf(track, all) };
  });
  lessons.sort((a, b) => Number(Boolean(a.owner)) - Number(Boolean(b.owner)));
  const boards = (link.boards ?? []).flatMap((id) => {
    const board = getBoard(id);
    return board ? [board] : [];
  });
  return (
    <section className={styles.practice} aria-labelledby="th-practice">
      <h3 id="th-practice">{t("practice.title")}</h3>
      {lessons.length ? (
        <ul className={styles.lessonLinks}>
          {lessons.map(({ id, track, owner }) => (
            <li key={id} data-other-board={owner ? true : undefined}>
              <Link to={`/lessons/${id}`}>
                <b>{id}</b>
                {track ? <span>{tc(`tracks.${track}.title`)}</span> : null}
                {owner ? <small>{t("practice.forBoard", { board: owner.display.short })}</small> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {boards.length ? (
        <p>
          <span className={styles.kicker}>{t("practice.boards")}</span>{" "}
          {boards.map((b, i) => (
            <span key={b.id}>
              {i ? ", " : ""}
              <Link to={`/boards/${b.id}`}>{b.display.short}</Link>
            </span>
          ))}
        </p>
      ) : null}
      {link.parts?.length ? (
        <p>
          <span className={styles.kicker}>{t("practice.parts")}</span>{" "}
          {link.parts.map((p) => th(`kit.items.${p as KitItemId}`)).join(", ")}
        </p>
      ) : null}
    </section>
  );
}
