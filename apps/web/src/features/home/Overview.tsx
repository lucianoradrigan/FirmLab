import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { RESOURCES_PATH, STUDY_PATH } from "@/content/study";
import { continueLesson, lessonState } from "@/domain/progress";
import { assistantChat } from "@/features/assistant/assistant-open";
import { MeetRadrigan } from "@/features/assistant/MeetRadrigan";
import { boardRender } from "@/features/board/board-render";
import { BoardThumb } from "@/features/board/BoardThumb";
import { useTracks } from "@/features/navigation/use-tracks";
import { progress, useTicks } from "@/features/progress/progress-store";
import { useStore } from "@/lib/storage";
import { BRAND } from "@/config/brand";
import { useBoardList } from "@/platform/board-store";
import { useBoard } from "@/platform/use-board";
import { Icon, type IconName } from "@/ui/Icon";
import { ContinueCard } from "./ContinueCard";
import styles from "./Overview.module.css";
import { TraceDecor } from "./TraceDecor";
import { GUIDED_PATH } from "@/features/labs/paths";

type FeatureKey = "labs" | "chip" | "theory" | "pcb" | "boards" | "settings" | "assistant" | "help";
type Feature = { key: FeatureKey; icon: IconName } & ({ to: string } | { action: "assistant" });

/** Every section of the top bar, in its order, then the tutor and the help. */
const FEATURES: readonly Feature[] = [
  { key: "labs", icon: "board", to: "/lessons" },
  { key: "chip", icon: "chip", to: "/datasheet" },
  { key: "theory", icon: "book", to: "/theory" },
  { key: "pcb", icon: "wire", to: "/pcb" },
  { key: "boards", icon: "module", to: "/boards" },
  { key: "settings", icon: "gear", to: "/settings" },
  { key: "assistant", icon: "bulb", action: "assistant" },
  { key: "help", icon: "info", to: "/help" },
];

const STEPS = ["board", "lab", "run", "learn"] as const;

/**
 * The home page, where the brand leads: what the platform is, what each section of the top bar is
 * for, how to use it, and where you left off on the active board.
 */
export function Overview() {
  const { t } = useTranslation(["home", "common"]);
  const board = useBoard();
  const boards = useBoardList();
  const tracks = useTracks();
  const ticks = useTicks();
  const lastId = useStore(progress.lastLesson);
  const all = tracks.flatMap((tr) => tr.lessons ?? []);
  const next = continueLesson(all, lastId, ticks);
  const nextTrack = tracks.find((tr) => tr.track.id === next?.track)?.track;

  return (
    <div className={styles.home}>
      <TraceDecor />
      {/* The platform first: what it is, one way in, and the boards it works with beside it. */}
      <header className={styles.hero} aria-labelledby="home-title">
        <div className={styles.lead}>
          <p className={styles.eyebrow}>{t("overview.platform.eyebrow")}</p>
          <h2 id="home-title" className={styles.title}>
            {BRAND.wordmark.join("")}
          </h2>
          <p className={styles.context}>{t("overview.platform.context")}</p>
          <div className={styles.actions}>
            <Link className={styles.primary} to={STUDY_PATH}>
              <Icon name="arrow" size={18} /> {t("common:study.start")}
            </Link>
            {lastId && next ? (
              <Link className={styles.secondary} to={`/lessons/${next.id}`}>
                {t("continue.continue")}
              </Link>
            ) : null}
            <Link className={styles.secondary} to={RESOURCES_PATH}>{t("common:study.resources")}</Link>
            <a
              className={styles.secondary}
              href="#how-title"
              onClick={(e) => {
                // The hash router owns location.hash: scroll to the section instead.
                e.preventDefault();
                document.getElementById("how-title")?.scrollIntoView();
              }}
            >
              <Icon name="info" size={16} /> {t("overview.platform.how")}
            </a>
            <Link className={styles.secondary} to="/theory">
              <Icon name="book" size={16} /> {t("overview.actions.theory")}
            </Link>
          </div>
        </div>
        <figure className={styles.hardware}>
          <ul className={styles.boards}>
            {boards.map((b) => (
              <li key={b.id}>
                <Link to={`/boards/${b.id}`} className={styles.boardTile}>
                  {boardRender(b) ? (
                    <img src={boardRender(b) ?? ""} alt="" width={720} height={480} loading="lazy" decoding="async" />
                  ) : (
                    <BoardThumb board={b} />
                  )}
                  <span className={styles.boardName}>{b.display.short}</span>
                </Link>
              </li>
            ))}
          </ul>
          <figcaption className={styles.caption}>{t("overview.platform.boards", { count: boards.length })}</figcaption>
        </figure>
      </header>

      <section aria-labelledby="features-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 id="features-title" className={styles.head}>
            {t("overview.features.title")}
          </h2>
          <p>{t("overview.pitch")}</p>
        </div>
        <ul className={styles.routes}>
          {FEATURES.map((f) => (
            <li key={f.key} className={styles.route}>
              <h3>
                <Icon name={f.icon} size={18} />
                {"to" in f ? (
                  <Link to={f.to} className={styles.cover}>
                    {t(`overview.features.${f.key}.title`)}
                  </Link>
                ) : (
                  <button type="button" className={styles.cover} onClick={assistantChat.open}>
                    {t(`overview.features.${f.key}.title`)}
                  </button>
                )}
              </h3>
              <p>{t(`overview.features.${f.key}.text`)}</p>
            </li>
          ))}
        </ul>
      </section>

      <MeetRadrigan />

      <section aria-labelledby="how-title" className={styles.section}>
        <h2 id="how-title" className={styles.head}>
          {t("overview.how.title")}
        </h2>
        <ol className={styles.steps}>
          {STEPS.map((s, i) => (
            <li key={s}>
              <span className={styles.n} aria-hidden="true">
                {i + 1}
              </span>
              <h3>{t(`overview.how.${s}.title`)}</h3>
              <p>{t(`overview.how.${s}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="continue-study" className={styles.section}>
        <h2 id="continue-study" className={styles.head}>
          {t("overview.continue.title")}
        </h2>
        {next && next.kind === "lesson" && nextTrack ? (
          <ContinueCard lesson={next} track={nextTrack} state={lessonState(next, ticks)} resumed={next.id === lastId} />
        ) : (
          <p>{t("overview.continue.none", { board: board.display.short })}</p>
        )}
        <p>
          <Link to={GUIDED_PATH}>{t("overview.continue.map", { board: board.display.short })}</Link>
        </p>
      </section>

      <section aria-labelledby="credits-title" className={styles.section}>
        <h2 id="credits-title" className={styles.head}>
          {t("overview.credits.title")}
        </h2>
        <ul className={styles.credits}>
          <li>{t("overview.credits.upstream")}</li>
          <li>{t("overview.credits.handbooks")}</li>
          <li>{t("overview.credits.tools")}</li>
        </ul>
      </section>
    </div>
  );
}
