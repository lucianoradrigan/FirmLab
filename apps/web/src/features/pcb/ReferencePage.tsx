import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useActiveBoard } from "@/platform/board-store";
import { Button, ButtonRow } from "@/ui/Button";
import { GlbStage } from "./GlbStage";
import { REFERENCE_PROJECTS, type ReferenceProject, referenceViews } from "./reference";
import { dynamicT } from "./i18n";
import { ReportSummary, ReportView } from "./ReportView";
import styles from "./pcb.module.css";

type View = "schematic" | "top" | "bottom" | "3d";
const VIEWS: readonly View[] = ["schematic", "top", "bottom", "3d"];

/**
 * #/pcb/reference: the course's reference KiCad project, a 2-layer shield for the DevKitC-1, and a
 * copy with one known DRC error. Schematic, both copper sides and the 3D board, as KiCad drew them,
 * with the ERC/DRC reports KiCad wrote: everything here works offline.
 */
/** The board the reference shield plugs into (packs/courses/pcb-v12/kicad/devkitc-shield). */
const SHIELD_HOST = "esp32-s3-devkitc1";

export function ReferencePage() {
  const { t } = useTranslation("pcb");
  const active = useActiveBoard();
  const [project, setProject] = useState<ReferenceProject>("devkitc-shield");
  const [view, setView] = useState<View>("top");
  const views = referenceViews(project);
  const shown: View = view === "3d" && !views.glb ? "top" : view;
  return (
    <section className={styles.page} aria-labelledby="ref-title">
      <header className={styles.header}>
        <p className={styles.kicker}>
          <Link to="/pcb">{t("home.kicker")}</Link>
        </p>
        <h2 id="ref-title">{t("reference.title")}</h2>
        <p>{t("reference.intro")}</p>
        {active.id === SHIELD_HOST ? null : (
          <p className={styles.boardNote} role="note">
            {t("reference.otherBoard", { board: active.display.short })}
          </p>
        )}
      </header>

      <div className={styles.card}>
        <ButtonRow role="group" aria-label={t("reference.project")}>
          {REFERENCE_PROJECTS.map((p) => (
            <Button key={p} pressed={project === p} onClick={() => setProject(p)}>
              {t(`reference.projects.${p}.name`)}
            </Button>
          ))}
        </ButtonRow>
        <p className={styles.small}>{t(`reference.projects.${project}.text`)}</p>
      </div>

      <div className={`${styles.card} ${styles.viewer}`}>
        <ButtonRow role="group" aria-label={t("reference.view")}>
          {VIEWS.map((v) => (
            <Button key={v} pressed={shown === v} disabled={v === "3d" && !views.glb} onClick={() => setView(v)}>
              {t(`reference.views.${v}`)}
            </Button>
          ))}
        </ButtonRow>
        {shown === "3d" && views.glb ? (
          <GlbStage src={views.glb} label={t("reference.alt3d")} />
        ) : (
          <img
            className={`${styles.paper} ${shown === "schematic" ? "" : styles.board}`}
            src={shown === "schematic" ? views.schematic : shown === "top" ? views.top : views.bottom}
            alt={dynamicT(t)(`reference.alt.${shown}`)}
            loading="lazy"
          />
        )}
        <ul className={styles.downloads}>
          <li>
            <a href={views.zip} download>
              {t("reference.download")}
            </a>
          </li>
          <li>
            <Link to="/pcb/check">{t("reference.tryCheck")}</Link>
          </li>
        </ul>
      </div>

      <ReportSummary results={[views.erc, views.drc]} />
      <div className={styles.grid}>
        <ReportView kind="erc" result={views.erc} />
        <ReportView kind="drc" result={views.drc} />
      </div>
    </section>
  );
}
