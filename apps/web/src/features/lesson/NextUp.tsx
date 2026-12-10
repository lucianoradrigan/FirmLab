import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { lessonPart, TRACK_PART } from "@/content/icons";
import { STUDY_PATH, moduleFor } from "@/content/study";
import { tracksFor } from "@/content/tracks";
import { useBoard } from "@/platform/use-board";
import type { LessonEntry, TrackId } from "@/domain/lesson";
import { neighbours } from "@/domain/progress";
import { goToSection } from "@/lib/active-section";
import { Icon } from "@/ui/Icon";
import { PartIcon } from "@/ui/parts/PartIcon";
import styles from "./NextUp.module.css";

/** The end of a long page: where to go next (the next lesson, or the next theme), or back up. */
export function NextUp({
  lessons,
  currentId,
  trackId,
}: {
  lessons: readonly LessonEntry[];
  currentId: string;
  trackId: TrackId;
}) {
  const { t } = useTranslation(["lesson", "common"]);
  const [params] = useSearchParams();
  const module = moduleFor(currentId);
  const routeModule = module?.id === params.get("study") ? module : undefined;
  const { prev, next } = neighbours(lessons, currentId);
  const context = new URLSearchParams();
  const filter = params.get("for");
  if (filter) context.set("for", filter);
  const temario = new URLSearchParams(context);
  if (routeModule) {
    context.set("study", routeModule.id);
    temario.set("module", routeModule.id);
  }
  const lessonLink = (id: string) => ({ pathname: `/lessons/${id}`, search: context.toString() });
  const studyLink = { pathname: STUDY_PATH, search: temario.toString() };
  const tracks = tracksFor(useBoard());
  const at = tracks.findIndex((t) => t.id === trackId);
  const nextTrack = at < 0 ? undefined : tracks.slice(at + 1).find((t) => !t.planned);

  return (
    <nav className={styles.next} aria-label={t("next.label")}>
      {next ? (
        <Link to={lessonLink(next.id)} className={styles.primary}>
          <PartIcon name={lessonPart(next.id, next.track)} size={64} className={styles.part} />
          <span className={styles.kicker}>{t("next.lesson")}</span>
          <span className={styles.title}>
            <b>{next.id}</b> {next.title}
          </span>
          <Icon name="arrow" size={22} />
        </Link>
      ) : nextTrack && !routeModule ? (
        <Link
          to={`/tracks/${nextTrack.id}`}
          className={styles.primary}
          style={{ "--track": `var(${nextTrack.color})` } as CSSProperties}
        >
          <PartIcon name={TRACK_PART[nextTrack.id]} size={64} className={styles.part} />
          <span className={styles.kicker}>{t("next.theme")}</span>
          <span className={styles.title}>{nextTrack.title}</span>
          <Icon name="arrow" size={22} />
        </Link>
      ) : (
        <Link to={studyLink} className={styles.primary}>
          <span className={styles.kicker}>{t("next.last")}</span>
          <span className={styles.title}>{t("common:study.backToStudy")}</span>
          <Icon name="grid" size={22} />
        </Link>
      )}
      <div className={styles.minor}>
        {prev ? (
          <Link to={lessonLink(prev.id)}>
            <Icon name="back" size={15} /> {prev.id} {prev.title}
          </Link>
        ) : null}
        <Link to={studyLink}>
          <Icon name="grid" size={15} /> {t("common:study.backToStudy")}
        </Link>
        <button type="button" onClick={() => goToSection("sec-goal")}>
          <Icon name="up" size={15} /> {t("next.top")}
        </button>
      </div>
    </nav>
  );
}
