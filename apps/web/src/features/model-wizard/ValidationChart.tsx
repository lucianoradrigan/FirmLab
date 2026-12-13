import { useTranslation } from "react-i18next";
import type { ChartSeries } from "./analyse";
import styles from "./wizard.module.css";

const W = 600;
const H = 140;

/** Measured against model over the held-out samples, one small chart per magnitude (Etapa 17.6). */
export function ValidationChart({ chart }: { readonly chart: readonly ChartSeries[] }) {
  const { t } = useTranslation("sensors");
  return (
    <figure className={styles.chart} aria-label={t("wizard.chart.label")}>
      <figcaption className={styles.legend}>
        <span data-series="measured">{t("wizard.chart.measured")}</span>
        <span data-series="model">{t("wizard.chart.model")}</span>
      </figcaption>
      {chart.map((s) => {
        const all = [...s.measured, ...s.model];
        const lo = Math.min(...all);
        const hi = Math.max(...all);
        const span = hi - lo || 1;
        const t0 = s.t[0] ?? 0;
        const t1 = s.t[s.t.length - 1] ?? 1;
        const path = (values: readonly number[]) =>
          values
            .map((v, i) => `${i ? "L" : "M"}${(((s.t[i] ?? 0) - t0) / (t1 - t0 || 1)) * W},${H - ((v - lo) / span) * H}`)
            .join("");
        return (
          <div key={s.name} className={styles.panel}>
            <p className={styles.panelTitle}>
              {s.name} ({s.unit}) · {lo.toPrecision(4)} – {hi.toPrecision(4)}
            </p>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t("wizard.chart.panel", { name: s.name })}>
              <path d={path(s.measured)} data-series="measured" />
              <path d={path(s.model)} data-series="model" />
            </svg>
          </div>
        );
      })}
    </figure>
  );
}
