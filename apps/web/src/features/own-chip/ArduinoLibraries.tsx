import { useTranslation } from "react-i18next";
import lock from "../../../../../infra/docker/arduino-libs/libs.json";
import styles from "./OwnChip.module.css";

// Línea P, P7.2: the Arduino libraries of the course's compiler: the list its image is built from.
export function ArduinoLibraries() {
  const { t, i18n } = useTranslation("own-chip");
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  return (
    <details className={styles.libs}>
      <summary>{t("libs.title")}</summary>
      <p>{t("libs.hint")}</p>
      <ul>
        {lock.libraries.map((l) => (
          <li key={l.name}>
            <code dir="ltr">{`#include <${l.headers[0] ?? ""}>`}</code> {l.what[lang]}
            <small>
              {l.name}, {t("libs.version", { version: l.version })}, {l.license}
            </small>
          </li>
        ))}
      </ul>
      <p className={styles.note}>{t("libs.old")}</p>
    </details>
  );
}
