import { useTranslation } from "react-i18next";
import type { BuildResult, Diagnostic } from "@/domain/emulator/runner-api";
import styles from "./emulator.module.css";

interface BuildReportProps {
  readonly build: BuildResult;
  /** Jump to a problem in the editor. */
  readonly onGo: (diagnostic: Diagnostic) => void;
}

/** The compiler's verdict: each problem in the student's files, then the whole output. */
export function BuildReport({ build, onGo }: BuildReportProps) {
  const { t } = useTranslation("emulator");
  return (
    <div className={styles.report}>
      {build.diagnostics.length > 0 && (
        <section aria-label={t("diagnostics.title")}>
          <ul className={styles.diagnostics}>
            {build.diagnostics.map((d, i) => (
              <li key={`${d.file}:${d.line}:${d.column}:${i}`} data-severity={d.severity}>
                <button
                  type="button"
                  className={styles.link}
                  onClick={() => onGo(d)}
                  aria-label={t("diagnostics.go", { file: d.file, line: d.line })}
                >
                  {t("diagnostics.at", { file: d.file, line: d.line })}
                </button>{" "}
                <span className={styles.severity}>{t(`diagnostics.${d.severity}`)}</span>{" "}
                <span className={styles.mono}>{d.message}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <details className={styles.log} open={!build.ok && build.diagnostics.length === 0}>
        <summary>{t("log")}</summary>
        <pre dir="ltr">{build.log}</pre>
      </details>
    </div>
  );
}
