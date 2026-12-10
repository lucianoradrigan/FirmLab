import { useTranslation } from "react-i18next";
import { STUDY_PATH, RESOURCES_PATH } from "@/content/study";
import { Link } from "react-router";
import { useTracks } from "@/features/navigation/use-tracks";
import { BoardBar } from "@/features/board/BoardBar";
import { MultiBoardGuides } from "@/features/integration/MultiBoardGuides";
import { LabsCrumbs } from "@/features/labs/LabsCrumbs";
import { useBoard } from "@/platform/use-board";
import { StateLegend } from "@/features/progress/LessonState";
import { useTicks } from "@/features/progress/progress-store";
import { BoardExplorer } from "./board3d/BoardExplorer";
import { KitFinder } from "./kit/KitFinder";
import styles from "./LabsHome.module.css";
import { TraceDecor } from "./TraceDecor";
import { TrackCard } from "./TrackCard";

/**
 * Labs → Guided (Etapa 14.2): every lab of the board picked in the bar, by theme, then the
 * multi-board guides; below, the parts on your bench and the board in 3D, for finding a lab by
 * what you have. Where you left off and what there is live on the Labs entry.
 */
export function LabsHome() {
  const ticks = useTicks();
  const { t } = useTranslation(["home", "common"]);
  const tracks = useTracks();
  const board = useBoard();
  const all = tracks.flatMap((t) => t.lessons ?? []);

  return (
    <div className={styles.home}>
      <TraceDecor />
      <LabsCrumbs current="guided" />
      <BoardBar section="labs" icon="board" />
      <header className={styles.guidedHead}>
        <h2 id="home-title" className={styles.title}>
          {t("guidedPage.title")}
        </h2>
        <p><Link to={STUDY_PATH}>{t("common:study.title")}</Link> · <Link to={RESOURCES_PATH}>{t("common:study.resources")}</Link></p>
        <p className={styles.guidedLead}>{t("guidedPage.lead", { board: board.display.short })}</p>
      </header>

      <section className={styles.map} aria-labelledby="map-title">
        <div className={styles.sectionHead}>
          <h2 id="map-title">{t("map.title")}</h2>
          <StateLegend />
        </div>
        <div className={styles.cards}>
          {tracks.map(({ track, lessons }) => (
            <TrackCard key={track.id} track={track} lessons={lessons} ticks={ticks} />
          ))}
        </div>
      </section>

      <MultiBoardGuides />

      <KitFinder tracks={tracks} />

      <section className={styles.board} aria-labelledby="board-title">
        <div className={styles.sectionHead}>
          <h2 id="board-title">{t("board.title")}</h2>
          <p>{t("board.introParts", { count: board.parts.length })}</p>
        </div>
        <BoardExplorer key={board.id} lessons={all} />
      </section>
    </div>
  );
}
