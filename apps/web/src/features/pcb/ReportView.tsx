import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { type CheckResult, EXPLAINED, ordered } from "@/domain/pcb/report";
import { unitHref } from "@/features/theory/data";
import { PCB_COURSE } from "@/domain/pcb/tutorials";
import { dynamicT } from "./i18n";
import styles from "./pcb.module.css";

/** One check (ERC or DRC) as KiCad reported it: the counts, then each violation, explained when we can. */
export function ReportView({ kind, result }: { kind: "erc" | "drc"; result: CheckResult }) {
  const { t } = useTranslation("pcb");
  const id = `report-${kind}`;
  if (!result.ran) {
    return (
      <section className={styles.card} aria-labelledby={id}>
        <h3 id={id}>{t(`report.${kind}`)}</h3>
        <p className={styles.muted}>{t(`report.skipped.${kind}`)}</p>
      </section>
    );
  }
  const clean = result.errors + result.warnings === 0;
  return (
    <section className={`${styles.card} ${styles.report}`} aria-labelledby={id}>
      <h3 id={id}>{t(`report.${kind}`)}</h3>
      <ul className={styles.counts}>
        {clean ? (
          <li className={styles.count} data-tone="ok">
            {t("report.clean")}
          </li>
        ) : (
          <>
            <li className={styles.count} data-tone={result.errors ? "error" : undefined}>
              {t("report.errors", { count: result.errors })}
            </li>
            <li className={styles.count} data-tone={result.warnings ? "warning" : undefined}>
              {t("report.warnings", { count: result.warnings })}
            </li>
          </>
        )}
        {kind === "drc" && result.parity ? <li className={styles.count}>{t("report.parity")}</li> : null}
      </ul>
      {clean ? null : (
        <ul className={styles.violations}>
          {ordered(result.violations).map((v, i) => {
            const unit = EXPLAINED[v.type];
            return (
              <li key={i} className={styles.violation} data-severity={v.severity}>
                <span className={styles.vtype}>
                  {t(`report.severity.${v.severity === "error" ? "error" : "warning"}`)} · {v.type}
                </span>
                <p>{v.description}</p>
                {unit ? (
                  <p className={styles.small}>
                    {dynamicT(t)(`violations.${v.type}`, { defaultValue: "" })}{" "}
                    <Link to={unitHref(PCB_COURSE, unit)}>{t("report.readMore")}</Link>
                  </p>
                ) : null}
                {v.items.length ? (
                  <ul>
                    {v.items.map((item, j) => (
                      <li key={j}>{item.description}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
