import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { newProject, progressOf } from "@/domain/integration";
import { BoardThumb } from "@/features/board/BoardThumb";
import { useBoardList } from "@/platform/board-store";
import { Icon } from "@/ui/Icon";
import { useGuideText } from "./guide-text";
import { GUIDES, guideState } from "./guides";
import styles from "./Integration.module.css";
import { projectStore, useProjects } from "./project-store";

/**
 * The integration page (Labs → Integration): what a multi-board project is, the guided labs that
 * start one, and the student's own projects, each one click from its editor.
 */
export function IntegrationHome() {
  const { t } = useTranslation("integration");
  const text = useGuideText();
  const projects = useProjects();
  const boards = useBoardList();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const boardOf = (id: string) => boards.find((b) => b.id === id);

  const startGuide = (id: string) => {
    const guide = GUIDES.find((g) => g.id === id);
    if (!guide) return;
    const existing = projects.find((p) => p.guide === id);
    if (existing) {
      void navigate(`/integration/${existing.id}`);
      return;
    }
    const project = newProject(text.title(id), guideState(guide, (s) => text.step(id, s, "title")), new Date(), id);
    projectStore.put(project);
    void navigate(`/integration/${project.id}`);
  };

  const create = (e: FormEvent) => {
    e.preventDefault();
    const project = newProject(name.trim() || t("projects.defaultName"), { boards: [], links: [], increments: [] });
    projectStore.put(project);
    void navigate(`/integration/${project.id}`);
  };

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <p className={styles.eyebrow}>{t("eyebrow")}</p>
        <h2 className={styles.title}>{t("title")}</h2>
        <p className={styles.lead}>{t("lead")}</p>
      </header>

      <section aria-labelledby="guided-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 id="guided-title">{t("guided.title")}</h3>
          <p>{t("guided.intro")}</p>
        </div>
        <ul className={styles.guides}>
          {GUIDES.map((g) => {
            const started = projects.some((p) => p.guide === g.id);
            return (
              <li key={g.id} className={styles.guide}>
                <div className={styles.guideBoards} aria-hidden="true">
                  {g.boards.map((id) => {
                    const b = boardOf(id);
                    return b ? (
                      <span key={id} className={styles.guideThumb}>
                        <BoardThumb board={b} />
                      </span>
                    ) : null;
                  })}
                </div>
                <h4>{text.title(g.id)}</h4>
                <p>{text.summary(g.id)}</p>
                <p className={styles.meta}>
                  {g.boards.map((id) => boardOf(id)?.display.short ?? id).join(" + ")} ·{" "}
                  {g.links.map((l) => t(`buses.${l.bus}`)).join(", ")} · {t("guided.steps", { count: g.steps.length })}
                </p>
                <button type="button" className={styles.primary} onClick={() => startGuide(g.id)}>
                  <Icon name="arrow" size={16} /> {started ? t("guided.open") : t("guided.start")}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="projects-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 id="projects-title">{t("projects.title")}</h3>
          <p>{t("projects.intro")}</p>
        </div>
        {projects.length ? (
          <ul className={styles.projects}>
            {projects.map((p) => {
              const { done, total } = progressOf(p);
              return (
                <li key={p.id} className={styles.project}>
                  <Link to={`/integration/${p.id}`} className={styles.projectLink}>
                    {p.name}
                  </Link>
                  <span className={styles.meta}>
                    {p.boards.map((id) => boardOf(id)?.display.short ?? id).join(" + ") || "—"}
                  </span>
                  <span className={styles.meta}>{t("projects.progress", { done, total })}</span>
                  <progress max={Math.max(total, 1)} value={done} aria-label={t("projects.progress", { done, total })} />
                  <button
                    type="button"
                    className={styles.quiet}
                    onClick={() => {
                      if (window.confirm(t("projects.deleteConfirm", { name: p.name }))) projectStore.remove(p.id);
                    }}
                  >
                    {t("projects.delete")}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.empty}>{t("projects.none")}</p>
        )}
        <form className={styles.newForm} onSubmit={create}>
          <label className={styles.field}>
            <span>{t("projects.new")}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("projects.namePlaceholder")} maxLength={80} />
          </label>
          <button type="submit" className={styles.secondary}>
            {t("projects.create")}
          </button>
        </form>
      </section>
    </div>
  );
}
