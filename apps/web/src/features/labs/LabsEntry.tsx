import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { GUIDED_IDS } from "@/content/guided";
import { RESOURCES_PATH, STUDY_PATH } from "@/content/study";
import { TRACKS } from "@/content/tracks";
import { boardLabs, sensorsIn } from "@/domain/labs-overview";
import { continueLesson, lessonState, tallyStates } from "@/domain/progress";
import { boardRender } from "@/features/board/board-render";
import { BoardThumb } from "@/features/board/BoardThumb";
import { ContinueCard } from "@/features/home/ContinueCard";
import { GUIDES } from "@/features/integration/guides";
import { useModuleText } from "@/features/integration/module-text";
import { PROJECTS_PATH } from "@/features/integration/paths";
import { useProjects } from "@/features/integration/project-store";
import { PROTOCOLS_PATH, protocolPath } from "@/features/protocols/paths";
import { pickLang } from "@/features/protocols/pick";
import { useTracks } from "@/features/navigation/use-tracks";
import { progress, useTicks } from "@/features/progress/progress-store";
import { useStore } from "@/lib/storage";
import { useBoardList } from "@/platform/board-store";
import { MCUS } from "@/platform/mcu-registry";
import { MODULES } from "@/platform/module-registry";
import { protocolList } from "@/platform/protocol-registry";
import { useBoard } from "@/platform/use-board";
import { Icon } from "@/ui/Icon";
import styles from "./LabsEntry.module.css";
import { GUIDED_PATH } from "./paths";


/** Distinct labs across the boards (both Raspberry Pis share theirs). */
function countLabs(labs: ReturnType<typeof boardLabs>): number {
  return new Set(labs.flatMap((l) => [...l.ids])).size;
}

/**
 * Labs (Etapa 14.2): what Guided and Projects are, what there is (counted from the packs, per
 * board: labs, the ones written step by step, where it simulates; the catalogue's sensors and
 * the protocols the blocks speak),
 * where the student left off, and the two ways in.
 */
export function LabsEntry() {
  const { t, i18n } = useTranslation(["home", "common"]);
  const lang = pickLang(i18n.language);
  const protocols = protocolList();
  const moduleText = useModuleText();
  // Counted from the packs (and any board added through the API), never written by hand.
  const labs = boardLabs(useBoardList(), TRACKS, GUIDED_IDS, MCUS);
  const sensors = sensorsIn(MODULES.values(), labs);
  const total = countLabs(labs);
  const board = useBoard();
  const ticks = useTicks();
  const lastId = useStore(progress.lastLesson);
  const tracks = useTracks();
  const projects = useProjects();
  const all = tracks.flatMap((tr) => tr.lessons ?? []);
  const open = all.filter((l) => l.kind === "lesson");
  const tally = tallyStates(open, ticks);
  const next = continueLesson(all, lastId, ticks);
  const nextTrack = tracks.find((tr) => tr.track.id === next?.track)?.track;

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.head}>
          <p className={styles.kicker}>{t("labsEntry.kicker")}</p>
          <h2 className={styles.title}>{t("labsEntry.title")}</h2>
          <p className={styles.lead}>{t("labsEntry.lead")}</p>
          <p><Link to={STUDY_PATH}>{t("common:study.title")}</Link> · <Link to={RESOURCES_PATH}>{t("common:study.resources")}</Link></p>
        </div>
        {/* The board the labs run on, in 3D (its render), beside the text. */}
        <figure className={styles.heroBoard}>
          <Link to={`/boards/${board.id}`} className={styles.heroBoardLink}>
            {boardRender(board) ? (
              <img src={boardRender(board) ?? ""} alt="" width={720} height={480} decoding="async" />
            ) : (
              <BoardThumb board={board} />
            )}
          </Link>
          <figcaption className={styles.heroCaption}>{t("labsEntry.board", { board: board.display.short })}</figcaption>
        </figure>
      </header>

      <div className={styles.ways}>
        <Link to={GUIDED_PATH} className={styles.way}>
          <span className={styles.wayIcon} aria-hidden="true">
            <Icon name="board" size={28} />
          </span>
          <b className={styles.wayTitle}>{t("labsEntry.guided.title")}</b>
          <span>{t("labsEntry.guided.text")}</span>
          <span className={styles.wayStats}>
            {t("labsEntry.guided.labs", { count: total })} · {t("labsEntry.guided.stepByStep", { count: GUIDED_IDS.size })}
          </span>
          <span className={styles.go}>
            {t("labsEntry.guided.go")} <Icon name="arrow" size={16} />
          </span>
        </Link>
        <Link to={PROJECTS_PATH} className={styles.way}>
          <span className={styles.wayIcon} aria-hidden="true">
            <Icon name="module" size={28} />
          </span>
          <b className={styles.wayTitle}>{t("labsEntry.projects.title")}</b>
          <span>{t("labsEntry.projects.text")}</span>
          <span className={styles.wayStats}>
            {projects.length ? t("labsEntry.projects.mine", { count: projects.length }) : t("labsEntry.projects.none")} ·{" "}
            {t("labsEntry.projects.guides", { count: GUIDES.length })}
          </span>
          <span className={styles.go}>
            {t("labsEntry.projects.go")} <Icon name="arrow" size={16} />
          </span>
        </Link>
      </div>

      {next && next.kind === "lesson" && nextTrack ? (
        <section aria-label={t("labsEntry.continue.title")} className={styles.section}>
          <p className={styles.muted}>
            {t("common:study.progressOnBoard", { done: tally.done, total: open.length, board: board.display.short })}
          </p>
          <ContinueCard lesson={next} track={nextTrack} state={lessonState(next, ticks)} resumed={next.id === lastId} />
        </section>
      ) : null}

      <section aria-labelledby="available-title" className={styles.section}>
        <h3 id="available-title">{t("labsEntry.available.title")}</h3>
        <p className={styles.muted}>{t("labsEntry.available.intro")}</p>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t("labsEntry.available.board")}</th>
                <th scope="col">{t("labsEntry.available.labs")}</th>
                <th scope="col">{t("labsEntry.available.sim")}</th>
              </tr>
            </thead>
            <tbody>
              {labs.map((l) => (
                <tr key={l.board.id}>
                  <th scope="row">{l.board.display.short}</th>
                  <td>
                    {t("labsEntry.available.labsCount", { count: l.labs })}
                    <br />
                    <span className={styles.muted}>{t("labsEntry.available.guidedCount", { count: l.guided })}</span>
                    {l.planned ? <span className={styles.muted}> · {t("common:study.plannedCount", { count: l.planned })}</span> : null}
                  </td>
                  <td>
                    {l.sim.engine && l.sim.runs ? (
                      <>
                        <b>{l.sim.name}</b> {t(`labsEntry.available.runs.${l.sim.runs}`)}
                        <br />
                        <span className={styles.muted}>
                          {l.sim.ok.length
                            ? t("labsEntry.available.tried", { list: l.sim.ok.join(", ") })
                            : t("labsEntry.available.chipOnly")}
                        </span>
                      </>
                    ) : (
                      <span className={styles.muted}>{t("labsEntry.available.noSim")}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="sensors-title" className={styles.section}>
        <h3 id="sensors-title">{t("labsEntry.sensors.title")}</h3>
        <p className={styles.muted}>{t("labsEntry.sensors.intro", { count: sensors.length })}</p>
        <ul className={styles.sensors}>
          {sensors.map((s) => (
            <li key={s.module.id}>
              <b>{moduleText.name(s.module.id)}</b>{" "}
              <span className={styles.muted}>
                {s.boards.length
                  ? t("labsEntry.sensors.simulatedOn", { boards: s.boards.map((b) => b.display.short).join(", ") })
                  : t("labsEntry.sensors.notSimulated")}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="protocols-title" className={styles.section}>
        <h3 id="protocols-title">{t("labsEntry.protocols.title")}</h3>
        <p className={styles.muted}>{t("labsEntry.protocols.intro", { count: protocols.length })}</p>
        <ul className={styles.sensors}>
          {protocols.map((p) => (
            <li key={p.id}>
              <Link to={protocolPath(p.id)}>
                <b>{p.name[lang]}</b>
              </Link>{" "}
              <span className={styles.muted}>{t(`protocols.layers.${p.layer}`)}</span>
            </li>
          ))}
        </ul>
        <p>
          <Link to={PROTOCOLS_PATH} className={styles.go}>
            {t("labsEntry.protocols.all")} <Icon name="arrow" size={16} />
          </Link>
        </p>
      </section>
    </div>
  );
}
