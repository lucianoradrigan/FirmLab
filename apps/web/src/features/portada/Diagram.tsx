import { useTranslation } from "react-i18next";
import { Icon } from "@/ui/Icon";
import styles from "./Portada.module.css";

const STEPS = [
  { key: "code", icon: "code" },
  { key: "wire", icon: "wire" },
  { key: "test", icon: "play" },
  { key: "board", icon: "board" },
] as const;

const HELP = ["tutor", "datasheet", "theory", "checks"] as const;

/**
 * Etapa 28.2: what FirmLab does, as one picture: the four steps of firmware work, left to right (top
 * to bottom on a phone), each with the tools the platform gives for it, and what helps on every step
 * underneath. It is HTML, not an image: it reads aloud as a list and follows the page's theme.
 */
export function Diagram() {
  const { t } = useTranslation("home");
  return (
    <figure className={styles.diagram} aria-labelledby="portada-diagram-caption">
      <ol className={styles.flow}>
        {STEPS.map((s, i) => (
          <li key={s.key} className={styles.step} data-step={s.key}>
            <span className={styles.stepNum} aria-hidden="true">
              {i + 1}
            </span>
            <Icon name={s.icon} size={30} />
            <strong className={styles.stepTitle}>{t(`portada.diagram.steps.${s.key}.title`)}</strong>
            <span className={styles.stepText}>{t(`portada.diagram.steps.${s.key}.text`)}</span>
            <ul className={styles.tools} aria-label={t("portada.diagram.toolsLabel")}>
              {(t(`portada.diagram.steps.${s.key}.tools`, { returnObjects: true }) as string[]).map((tool) => (
                <li key={tool}>{tool}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <div className={styles.help}>
        <strong className={styles.helpTitle}>{t("portada.diagram.help.title")}</strong>
        <ul>
          {HELP.map((h) => (
            <li key={h}>
              <Icon name={h === "tutor" ? "bulb" : h === "datasheet" ? "chip" : h === "theory" ? "book" : "check"} size={18} />
              {t(`portada.diagram.help.${h}`)}
            </li>
          ))}
        </ul>
      </div>
      <figcaption id="portada-diagram-caption" className={styles.diagramCaption}>
        {t("portada.diagram.caption")}
      </figcaption>
    </figure>
  );
}
