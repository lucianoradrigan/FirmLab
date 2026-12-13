import { useTranslation } from "react-i18next";
import type { ChartSample } from "./use-model-player";
import { HISTORY_S } from "./use-model-player";
import styles from "./sensors.module.css";

const W = 300;
const H = 40;
/**
 * One colour per magnitude: the topic colours of Etapa 15 (styles/tokens.css), checked for
 * contrast and for colour-blind separation in both themes (styles/topic-colours.test.ts).
 */
export const SERIES_COLOURS = [
  "var(--topic-basics)",
  "var(--topic-signal)",
  "var(--topic-power)",
  "var(--topic-libraries)",
  "var(--topic-projects)",
  "var(--topic-verification)",
] as const;

export interface ChartSeries {
  readonly name: string;
  readonly label: string;
  readonly unit: string;
}

/** The decimals that show a value's change without noise digits. */
export function decimalsFor(span: number): number {
  if (span >= 100) return 0;
  if (span >= 10) return 1;
  if (span >= 1) return 2;
  return 3;
}

/** A magnitude's range in the window, never flat (a constant line sits mid-height). */
export function rangeOf(values: readonly number[]): { lo: number; hi: number } {
  if (!values.length) return { lo: 0, hi: 1 };
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi - lo < 1e-9) {
    const pad = Math.max(Math.abs(hi) * 0.01, 1e-3);
    lo -= pad;
    hi += pad;
  }
  return { lo, hi };
}

/**
 * The live values of a sensor model, one small chart per magnitude over the last HISTORY_S
 * seconds, each with its last value and its range in text (what a screen reader reads).
 */
export function LiveChart({ series, history }: { readonly series: readonly ChartSeries[]; readonly history: readonly ChartSample[] }) {
  const { t } = useTranslation("sensors");
  const last = history.at(-1);
  if (!last) return <p className={styles.muted}>{t("chart.empty")}</p>;
  const from = last.t - HISTORY_S;
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.chartTitle}>{t("chart.title", { s: HISTORY_S })}</figcaption>
      <ul className={styles.rows}>
        {series.map((s, i) => {
          const values = history.map((h) => h.values[s.name]).filter((v): v is number => v !== undefined && Number.isFinite(v));
          const { lo, hi } = rangeOf(values);
          const digits = decimalsFor(hi - lo);
          const x = (tt: number) => ((tt - from) / HISTORY_S) * W;
          const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
          const points = history
            .flatMap((h) => {
              const v = h.values[s.name];
              return v === undefined || !Number.isFinite(v) ? [] : [`${x(h.t).toFixed(1)},${y(v).toFixed(1)}`];
            })
            .join(" ");
          const now = last.values[s.name];
          const text = t("chart.row", {
            name: s.label,
            value: now === undefined ? "—" : now.toFixed(digits),
            unit: s.unit,
            lo: lo.toFixed(digits),
            hi: hi.toFixed(digits),
          });
          return (
            <li key={s.name} className={styles.row}>
              <span className={styles.rowLabel}>
                <span className={styles.swatch} style={{ background: SERIES_COLOURS[i % SERIES_COLOURS.length] }} aria-hidden="true" />
                {text}
              </span>
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={styles.spark} aria-hidden="true">
                <polyline points={points} fill="none" stroke={SERIES_COLOURS[i % SERIES_COLOURS.length]} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              </svg>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
