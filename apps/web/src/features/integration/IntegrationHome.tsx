import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { newProject, progressOf } from "@/domain/integration";
import { PROJECT_EXTENSION, PROJECT_MAX_CHARS, readProjectFile } from "@/domain/project-file";
import { LabsCrumbs } from "@/features/labs/LabsCrumbs";
import { useBoardList } from "@/platform/board-store";
import { Icon } from "@/ui/Icon";
import { useGuideText } from "./guide-text";
import { guideById } from "./guides";
import { MultiBoardGuides } from "./MultiBoardGuides";
import styles from "./Integration.module.css";
import { projectPath } from "./paths";
import { projectStore, useProjects } from "./project-store";
import { GUIDED_PATH } from "@/features/labs/paths";

/**
 * Labs → Projects (Etapa 13.4, its own page since 14.2): free building with several boards. The student's projects, each
 * one click from its editor (those started from a guided lab say which), and a blank one.
 */
export function IntegrationHome() {
  const { t } = useTranslation("integration");
  const text = useGuideText();
  const projects = useProjects();
  const boards = useBoardList();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [opened, setOpened] = useState<{ readonly ok: boolean; readonly text: string } | null>(null);
  const boardOf = (id: string) => boards.find((b) => b.id === id);

  const create = (e: FormEvent) => {
    e.preventDefault();
    const project = newProject(name.trim() || t("projects.defaultName"), { boards: [], links: [], increments: [] });
    projectStore.put(project);
    void navigate(projectPath(project.id));
  };

  const open = async (file: File | undefined) => {
    if (!file) return;
    // What is too large is cut here, not loaded whole; its reader says so.
    const r = readProjectFile(await file.slice(0, PROJECT_MAX_CHARS * 4).text(), new Set(projects.map((p) => p.id)));
    if (r.ok) {
      projectStore.put(r.project);
      setOpened({ ok: true, text: t("file.imported", { name: r.project.name }) });
    } else setOpened({ ok: false, text: t(`file.errors.${r.reason}`) });
  };

  return (
    <div className={styles.page}>
      <LabsCrumbs current="projects" />
      <header className={styles.head}>
        <p className={styles.eyebrow}>{t("eyebrow")}</p>
        <h2 className={styles.title}>{t("title")}</h2>
        <p className={styles.lead}>{t("lead")}</p>
      </header>

      <section aria-labelledby="projects-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 id="projects-title">{t("projects.title")}</h3>
          <p>{t("projects.intro")}</p>
        </div>
        {projects.length ? (
          <ul className={styles.projects}>
            {projects.map((p) => {
              const { done, total } = progressOf(p);
              const guide = guideById(p.guide);
              return (
                <li key={p.id} className={styles.project}>
                  <span className={styles.projectName}>
                    <Link to={projectPath(p.id)} className={styles.projectLink}>
                      {p.name}
                    </Link>
                    {guide ? (
                      <span className={styles.fromGuide}>
                        <Icon name="check" size={14} /> {t("projects.fromGuide", { guide: text.title(guide.id) })}
                      </span>
                    ) : null}
                  </span>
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
          <p className={styles.empty}>
            {t("projects.none")} <Link to={GUIDED_PATH}>{t("projects.toGuided")}</Link>
          </p>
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
        <div className={styles.fileRow}>
          <label className={styles.secondary}>
            <input
              className={styles.fileInput}
              type="file"
              accept={`${PROJECT_EXTENSION},application/json`}
              onChange={(e) => {
                void open(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {t("file.import")}
          </label>
          <span role={opened?.ok === false ? "alert" : "status"} className={styles.meta}>
            {opened?.text ?? ""}
          </span>
        </div>
      </section>

      {/* Start from a guide: the same multi-board guides Guided lists. */}
      <MultiBoardGuides />
    </div>
  );
}
