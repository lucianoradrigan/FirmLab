import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { NeedsApi } from "./ApiNotice";
import { ProjectCheck } from "./ProjectCheck";
import { REFERENCE_PROJECTS, referenceViews } from "./reference";
import styles from "./pcb.module.css";

/** #/pcb/check: a KiCad project checked by KiCad 10 itself (ProjectCheck), with two samples to try. */
export function CheckPage() {
  const { t } = useTranslation("pcb");
  return (
    <section className={styles.page} aria-labelledby="check-title">
      <header className={styles.header}>
        <p className={styles.kicker}>
          <Link to="/pcb">{t("home.kicker")}</Link>
        </p>
        <h2 id="check-title">{t("check.title")}</h2>
        <p>{t("check.intro")}</p>
      </header>
      <NeedsApi>
        <ProjectCheck samples={REFERENCE_PROJECTS.map((p) => ({ name: p, label: t(`check.sample.${p}`), zip: referenceViews(p).zip }))} />
      </NeedsApi>
    </section>
  );
}
