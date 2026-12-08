import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { bySeverity, type CheckResult, EXPLAINED, type Severity, totals } from "@/domain/pcb/report";
import { Icon, type IconName } from "@/ui/Icon";
import { unitHref } from "@/features/theory/data";
import { PCB_COURSE } from "@/domain/pcb/tutorials";
import { dynamicT } from "./i18n";
import styles from "./pcb.module.css";

const SEVERITY_ICON: Readonly<Record<Severity, IconName>> = { error: "close", warning: "warning" };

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
      {clean
        ? null
        : // Etapa 15.2: grouped by severity, each group under its icon, name and count.
          bySeverity(result.violations).map((group) => (
            <section key={group.severity} className={styles.severityGroup} data-severity={group.severity}>
              <h4>
                <Icon name={SEVERITY_ICON[group.severity]} size={16} stroke={2.2} />
                {t(`report.${group.severity === "error" ? "errors" : "warnings"}`, { count: group.violations.length })}
              </h4>
        <ul className={styles.violations}>
          {group.violations.map((v, i) => {
            const unit = EXPLAINED[v.type];
            return (
              <li key={i} className={styles.violation} data-severity={group.severity}>
                <span className={styles.vtype}>
                  {t(`report.severity.${group.severity}`)} · {v.type}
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
            </section>
          ))}
    </section>
  );
}

/** Etapa 15.2: the whole check at a glance, over its ERC and DRC: «3 errors, 5 warnings», or clean. */
export function ReportSummary({ results }: { results: readonly CheckResult[] }) {
  const { t } = useTranslation("pcb");
  const { errors, warnings } = totals(results);
  const tone = errors ? "error" : warnings ? "warning" : "ok";
  return (
    <p className={styles.reportSummary} data-tone={tone} role="status">
      <Icon name={errors ? "close" : warnings ? "warning" : "check"} size={20} stroke={2.2} />
      {errors + warnings === 0
        ? t("report.clean")
        : t("report.summary", { errors: t("report.errors", { count: errors }), warnings: t("report.warnings", { count: warnings }) })}
    </p>
  );
}
