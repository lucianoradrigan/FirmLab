import { useTranslation } from "react-i18next";
import type { Sample } from "@/domain/iot-sim";
import styles from "./Iot.module.css";

const W = 600;
const H = 180;
const WINDOW_MS = 60_000;
/** One series colour per node, from the design tokens. */
const COLOURS = ["var(--accent)", "var(--w-dc)", "var(--sound)", "var(--ble)"];

/**
 * What the gateway received, as temperature over the last minute, one line per node: a gap is a
 * stretch where messages were lost. An SVG with a text summary for screen readers.
 */
export function TelemetryChart({ series, now }: { readonly series: ReadonlyMap<string, readonly Sample[]>; readonly now: number }) {
  const { t } = useTranslation("integration");
  const from = Math.max(0, now - WINDOW_MS);
  const entries = [...series.entries()].map(([node, samples]) => [node, samples.filter((s) => s.t >= from)] as const);
  const values = entries.flatMap(([, s]) => s.map((x) => x.celsius));
  if (!values.length) return <p className={styles.note}>{t("iot.chart.empty")}</p>;
  const lo = Math.floor(Math.min(...values) - 0.5);
  const hi = Math.ceil(Math.max(...values) + 0.5);
  const x = (tMs: number) => ((tMs - from) / WINDOW_MS) * W;
  const y = (c: number) => H - ((c - lo) / (hi - lo)) * H;
  const summary = entries
    .map(([node, s]) => t("iot.chart.node", { node, count: s.length, last: s.at(-1)?.celsius.toFixed(2) ?? "—" }))
    .join(" · ");
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.sub}>{t("iot.chart.title", { lo, hi })}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} preserveAspectRatio="none">
        <line x1={0} x2={W} y1={H} y2={H} className={styles.axis} />
        {entries.map(([node, s], i) => {
          // A gap of more than two intervals breaks the line: lost messages show as holes.
          const segments: Sample[][] = [];
          for (const p of s) {
            const last = segments.at(-1);
            const prev = last?.at(-1);
            if (last && prev && p.seq === prev.seq + 1) last.push(p);
            else segments.push([p]);
          }
          return segments.map((seg, k) => (
            <polyline
              key={`${node}-${k}`}
              points={seg.map((p) => `${x(p.t).toFixed(1)},${y(p.celsius).toFixed(1)}`).join(" ")}
              fill="none"
              stroke={COLOURS[i % COLOURS.length]}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          ));
        })}
      </svg>
      <ul className={styles.legend}>
        {entries.map(([node, s], i) => (
          <li key={node}>
            <span className={styles.swatch} style={{ background: COLOURS[i % COLOURS.length] }} />
            {t("iot.chart.node", { node, count: s.length, last: s.at(-1)?.celsius.toFixed(2) ?? "—" })}
          </li>
        ))}
      </ul>
    </figure>
  );
}
