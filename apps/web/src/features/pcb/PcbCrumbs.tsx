import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import styles from "./pcb-home.module.css";

/** «PCB design › …»: where the page sits in the PCB section, each level but the last a way back. */
export function PcbCrumbs({ trail }: { readonly trail: readonly { readonly label: string; readonly to?: string }[] }) {
  const { t } = useTranslation("pcb");
  return (
    <nav aria-label={t("calc.breadcrumbs")} className={styles.crumbs}>
      <ol>
        <li>
          <Link to="/pcb">{t("home.crumb")}</Link>
        </li>
        {trail.map((step, i) =>
          step.to && i < trail.length - 1 ? (
            <li key={step.label}>
              <Link to={step.to}>{step.label}</Link>
            </li>
          ) : (
            <li key={step.label} aria-current="page">
              {step.label}
            </li>
          ),
        )}
      </ol>
    </nav>
  );
}
