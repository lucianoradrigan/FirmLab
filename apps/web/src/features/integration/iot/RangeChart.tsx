import { type Environment, linkBudget, MIN_DISTANCE_M, type RadioProfile, rangeM } from "@firmlab/sim-core/rf";
import { useTranslation } from "react-i18next";
import { distanceText } from "./radio-text";
import styles from "./Iot.module.css";

const W = 320;
const H = 130;
const L = 38;
const B = 20;
const POINTS = 80;

/**
 * Línea T, T4.8: a radio's signal and its lost packets against the distance, one panel each over the
 * same axis, with where the link is now. The curve has no shadowing: a link with it sits off the line.
 */
export function RangeChart(props: {
  readonly profile: RadioProfile;
  readonly env: Environment;
  readonly bytes: number;
  readonly at: { readonly distanceM: number; readonly rssiDbm: number; readonly per: number };
}) {
  const { t } = useTranslation("integration");
  const { profile, env, bytes, at } = props;
  const range = rangeM(profile, env);
  // A decade either side of the sensitivity's distance, and always the point.
  const lo = Math.log10(Math.max(MIN_DISTANCE_M, Math.min(range / 30, at.distanceM / 2)));
  const hi = Math.log10(Math.max(range * 4, at.distanceM * 2, 1));
  const x = (d: number) => L + ((Math.log10(Math.max(MIN_DISTANCE_M, d)) - lo) / (hi - lo)) * (W - L - 8);
  const curve = Array.from({ length: POINTS + 1 }, (_, i) => {
    const d = 10 ** (lo + ((hi - lo) * i) / POINTS);
    return linkBudget(profile, env, { distanceM: d, bytes });
  });
  const ticks = Array.from({ length: Math.floor(hi) - Math.ceil(lo) + 1 }, (_, i) => 10 ** (Math.ceil(lo) + i));
  const top = Math.ceil(Math.max(at.rssiDbm, ...curve.map((c) => c.rssiDbm)) / 10) * 10;
  const bottom = Math.floor(Math.min(at.rssiDbm, profile.sensitivityDbm - 10) / 10) * 10;
  const panels = [
    { key: "rssi", y: (v: number) => 8 + ((top - v) / (top - bottom)) * (H - B - 8), marks: [top, Math.round((top + bottom) / 2), bottom], value: at.rssiDbm, of: (c: (typeof curve)[number]) => Math.max(bottom, c.rssiDbm) },
    { key: "per", y: (v: number) => 8 + ((100 - v) / 100) * (H - B - 8), marks: [100, 50, 0], value: at.per * 100, of: (c: (typeof curve)[number]) => c.per * 100 },
  ] as const;
  const values = { d: distanceText(at.distanceM), rssi: at.rssiDbm.toFixed(1), per: (at.per * 100).toFixed(1), range: distanceText(range), sens: profile.sensitivityDbm };
  return (
    <figure className={styles.ranges}>
      {panels.map((p) => (
        <div key={p.key}>
          <p className={styles.sub}>{t(`iot.radio.chart.${p.key}`)}</p>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t(`iot.radio.chart.${p.key}Label`, values)}>
            {p.marks.map((m) => (
              <g key={m}>
                <line x1={L} x2={W - 8} y1={p.y(m)} y2={p.y(m)} className={styles.axis} />
                <text x={L - 5} y={p.y(m) + 4} textAnchor="end" className={styles.tick}>
                  {m}
                </text>
              </g>
            ))}
            {ticks.map((d) => (
              <text key={d} x={x(d)} y={H - 5} textAnchor="middle" className={styles.tick}>
                {distanceText(d)}
              </text>
            ))}
            {p.key === "rssi" ? <line x1={L} x2={W - 8} y1={p.y(profile.sensitivityDbm)} y2={p.y(profile.sensitivityDbm)} className={styles.limit} /> : null}
            <polyline points={curve.map((c) => `${x(c.distanceM).toFixed(1)},${p.y(p.of(c)).toFixed(1)}`).join(" ")} className={styles.curve} />
            <circle cx={x(at.distanceM)} cy={p.y(p.value)} r={5} className={styles.now} />
          </svg>
        </div>
      ))}
      <figcaption className={styles.note}>{t("iot.radio.chart.caption", values)}</figcaption>
    </figure>
  );
}
