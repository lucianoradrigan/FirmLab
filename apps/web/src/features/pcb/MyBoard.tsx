import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/use-locale";
import { healthQuery } from "./api";
import { ProjectCheck } from "./ProjectCheck";
import type { VisualTutorial } from "./visual-tutorials";
import { viewUrl } from "./visual-tutorials";
import styles from "./visual.module.css";

/**
 * «Check my board», at the end of a visual tutorial. With the API, KiCad checks the reader's
 * project; without it, the same thing by eye: what each step had to leave.
 */
export function MyBoard({ tutorial }: { tutorial: VisualTutorial }) {
  const { t } = useTranslation("pcb");
  const lang = useLocale() === "es" ? "es" : "en";
  const health = useQuery(healthQuery);
  const { id, steps, views } = tutorial;
  const online = health.data?.ok === true;
  return (
    <section className={styles.myBoard} aria-labelledby="my-board">
      <h4 id="my-board">{t("visual.mine.title")}</h4>
      {online ? (
        <>
          <p>{t("visual.mine.online")}</p>
          <ProjectCheck
            samples={Object.entries(steps.states).flatMap(([name, state]) => {
              const view = views.states[name];
              return view ? [{ name, label: t("visual.mine.sample", { state: state.text[lang] }), zip: viewUrl(id, view.zip) }] : [];
            }).slice(-2)}
          />
        </>
      ) : (
        <p>{t("visual.mine.offline")}</p>
      )}
      <ul className={styles.checklist}>
        {Object.entries(steps.steps).map(([key, s]) => (
          <li key={key}>
            <label>
              <input type="checkbox" /> <span>{s.see[lang]}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
