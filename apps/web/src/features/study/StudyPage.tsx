import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { PCB_SEQUENCE, RESOURCES_PATH, STUDY_MODULES, STUDY_PATH, modesOfEntry } from "@/content/study";
import { GUIDED_IDS } from "@/content/guided";
import { isLessonDone } from "@/domain/progress";
import { GUIDED_PATH } from "@/features/labs/paths";
import { useTicks } from "@/features/progress/progress-store";
import { useBoardList } from "@/platform/board-store";
import { useBoard } from "@/platform/use-board";
import styles from "./Study.module.css";
import { useStudyLessons } from "./use-study-lessons";

export function StudyPage() {
  const { t } = useTranslation("common");
  const [params, setParams] = useSearchParams();
  const boards = useBoardList();
  const active = useBoard();
  const lessons = useStudyLessons();
  const ticks = useTicks();
  const boardFilter = boards.find((board) => board.id === params.get("for"));
  const selectedModule = STUDY_MODULES.find((item) => item.id === params.get("module"));
  const modules = selectedModule ? [selectedModule] : STUDY_MODULES;
  const groups = modules.map((item) => ({
    item,
    lessons: item.lessons.flatMap((id) => {
      const lesson = lessons.get(id);
      if (!lesson) return [];
      const compatible = boards.filter((board) => board.tracks.includes(lesson.track));
      if (boardFilter && !compatible.includes(boardFilter)) return [];
      const board = boardFilter ?? compatible.find((it) => it.id === active.id) ?? compatible[0];
      return [{ lesson, compatible, board }];
    }),
  })).filter((group) => group.lessons.length);

  return (
    <div className={styles.page}>
      <title>{t("study.title")}</title>
      <header>
        <h1>{t("study.title")}</h1>
        <p>{t("study.intro")}</p>
        <nav className={styles.links} aria-label={t("study.title")}>
          <Link to={GUIDED_PATH}>{t("study.labMap")}</Link>
          <Link to={RESOURCES_PATH}>{t("study.resources")}</Link>
          <Link to="/lessons/projects">{t("study.projects")}</Link>
          <Link to="/pcb/tutorials">{t("study.pcbLibrary")}</Link>
        </nav>
      </header>
      <div className={styles.filters}>
        <label>
          {t("study.board")}
          <select value={boardFilter?.id ?? ""} onChange={(event) => {
            const next = new URLSearchParams(params);
            if (event.target.value) next.set("for", event.target.value);
            else next.delete("for");
            setParams(next);
          }}>
            <option value="">{t("study.allBoards")}</option>
            {boards.map((board) => <option key={board.id} value={board.id}>{board.name}</option>)}
          </select>
        </label>
        {selectedModule ? <Link to={STUDY_PATH}>{t("study.allModules")}</Link> : null}
      </div>
      {!groups.length ? <p>{t("study.noResults")}</p> : null}
      <div className={styles.groups}>
        {groups.map(({ item, lessons: entries }) => {
          const available = entries.filter(({ lesson }) => lesson.kind === "lesson");
          const done = available.filter(({ lesson }) => isLessonDone(lesson, ticks)).length;
          return (
            <section key={item.id} className={styles.card}>
              <h2>{t(`study.modules.${item.id}.title`)}</h2>
              <p>{t(`study.levels.${item.level}`)} · {t("study.completed", { done, total: available.length })}</p>
              <p>{t(`study.modules.${item.id}.before`)}</p>
              <ol>
                {entries.map(({ lesson, board, compatible }) => (
                  <li key={lesson.id}>
                    {lesson.kind === "planned" ? (
                      <span>{lesson.title} · {t("study.planned")}</span>
                    ) : (
                      <>
                        <Link to={{ pathname: `/lessons/${lesson.id}`, search: new URLSearchParams({
                          study: item.id,
                          ...(board ? { board: board.id } : {}),
                          ...(boardFilter ? { for: boardFilter.id } : {}),
                        }).toString() }}>
                          {lesson.heading}
                        </Link>
                        <span className={styles.details}>
                          {lesson.id} · {compatible.map((it) => it.display.short).join(" / ")} · {modesOfEntry(lesson).map((mode) => t(`study.modes.${mode}`)).join(" · ")}
                          {GUIDED_IDS.has(lesson.id) ? ` · ${t("study.guided")}` : ""}
                          {isLessonDone(lesson, ticks) ? ` · ${t("states.done.label")}` : ""}
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
        {!selectedModule && !boardFilter ? (
          <section className={styles.card}>
            <h2>{t("study.pcb")}</h2>
            <p>{t("study.pcbBefore")}</p>
            <ol>
              {PCB_SEQUENCE.map(({ id, unit }) => (
                <li key={id}><Link to={`/pcb/tutorials/${unit}`}>{t(`study.pcbSteps.${id}`)}</Link></li>
              ))}
            </ol>
            <Link to="/pcb/tutorials">{t("study.pcbLibrary")}</Link>
          </section>
        ) : null}
      </div>
    </div>
  );
}
