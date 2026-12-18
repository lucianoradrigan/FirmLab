import { useTranslation } from "react-i18next";
import { BoardThumb } from "@/features/board/BoardThumb";
import { useBoardList } from "@/platform/board-store";
import { Icon } from "@/ui/Icon";
import { useGuideText } from "./guide-text";
import { GUIDES, guideState } from "./guides";
import { LabConnection } from "./LabConnection";
import styles from "./Integration.module.css";
import { useProjects } from "./project-store";
import { useStartGuide } from "./use-start-guide";

/** Labs → Guided → "Several boards": the integration guides, each one click from its project. */
export function MultiBoardGuides() {
  const { t } = useTranslation("integration");
  const text = useGuideText();
  const projects = useProjects();
  const boards = useBoardList();
  const start = useStartGuide();
  const boardOf = (id: string) => boards.find((b) => b.id === id);
  return (
    <section aria-labelledby="multi-title" className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 id="multi-title">{t("multi.title")}</h2>
        <p>{t("multi.intro")}</p>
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
              <h3>{text.title(g.id)}</h3>
              <p>{text.summary(g.id)}</p>
              <p className={styles.meta}>
                {g.boards.map((id) => boardOf(id)?.display.short ?? id).join(" + ")} ·{" "}
                {g.links.map((l) => t(`buses.${l.bus}`)).join(", ")} · {t("guided.steps", { count: g.steps.length })}
              </p>
              <button type="button" className={styles.primary} onClick={() => start(g.id)}>
                <Icon name="arrow" size={16} /> {started ? t("guided.open") : t("guided.start")}
              </button>
              {/* Etapa 26.5: its assembly, in the projects' views. */}
              <details className={styles.guideConnection}>
                <summary>{t("lab.connection")}</summary>
                <LabConnection name={text.title(g.id)} state={guideState(g, () => "")} onOpen={() => start(g.id)} openLabel={started ? t("guided.open") : t("guided.start")} />
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
